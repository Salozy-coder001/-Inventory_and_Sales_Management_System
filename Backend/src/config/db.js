const fs = require('fs');
const path = require('path');

function resolveMysqlUri() {
  const url = process.env.DATABASE_URL || process.env.MYSQL_URL || '';
  if (url && /^mysql(\+[^:]+)?:\/\//i.test(url)) {
    return url.replace(/^mysql\+[^:]+:\/\//i, 'mysql://');
  }
  if (process.env.MYSQL_HOST && process.env.MYSQL_DATABASE) {
    const user = encodeURIComponent(process.env.MYSQL_USER || 'root');
    const pass = encodeURIComponent(process.env.MYSQL_PASSWORD || '');
    const port = process.env.MYSQL_PORT || '3306';
    return `mysql://${user}:${pass}@${process.env.MYSQL_HOST}:${port}/${process.env.MYSQL_DATABASE}`;
  }
  return null;
}

const mysqlUri = resolveMysqlUri();
const isMySql = Boolean(mysqlUri);
const dbDialect = isMySql ? 'mysql' : 'sqlite';

function adaptSqlForMysql(sql) {
  return sql
    .replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, 'INSERT IGNORE INTO')
    .replace(
      /ON\s+CONFLICT\s*\(\s*branch_id\s*,\s*product_id\s*\)\s+DO\s+NOTHING/gi,
      'ON DUPLICATE KEY UPDATE branch_id = branch_id'
    )
    .replace(/datetime\(\s*'now'\s*,\s*'-(\d+)\s+days?'\s*\)/gi, 'DATE_SUB(NOW(), INTERVAL $1 DAY)')
    .replace(/datetime\(\s*'now'\s*\)/gi, 'NOW()')
    .replace(/date\(\s*'now'\s*\)/gi, 'CURDATE()')
    .replace(/strftime\(\s*'%Y-%m'\s*,\s*'now'\s*\)/gi, "DATE_FORMAT(NOW(), '%Y-%m')")
    .replace(/strftime\(\s*'%Y-%m'\s*,\s*([^)]+)\)/gi, "DATE_FORMAT($1, '%Y-%m')")
    .replace(/CAST\(\s*([^\s]+)\s+AS\s+TEXT\s*\)/gi, 'CAST($1 AS CHAR)');
}

function buildMysqlPoolConfig(uriStr) {
  const parsed = new URL(uriStr);
  const sslMode = (
    parsed.searchParams.get('ssl-mode') ||
    parsed.searchParams.get('ssl') ||
    ''
  ).toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1|::1)$/i.test(parsed.hostname);
  const disableSsl =
    String(process.env.MYSQL_SSL || '').toLowerCase() === 'false' ||
    sslMode === 'false' ||
    sslMode === 'disabled' ||
    (isLocal && String(process.env.MYSQL_SSL || '').toLowerCase() !== 'true');

  const config = {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username || ''),
    password: decodeURIComponent(parsed.password || ''),
    database: parsed.pathname ? decodeURIComponent(parsed.pathname.replace(/^\//, '')) : undefined,
    waitForConnections: true,
    connectionLimit: 10,
    connectTimeout: 20000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    dateStrings: true,
    decimalNumbers: true,
    multipleStatements: true,
  };

  if (!disableSsl) {
    config.ssl = {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: false,
    };
  }

  return config;
}

let mysqlPool = null;
let sqliteDb = null;

if (isMySql) {
  const mysql = require('mysql2/promise');
  mysqlPool = mysql.createPool(buildMysqlPoolConfig(mysqlUri));
  mysqlPool.on('connection', (conn) => {
    conn.query(
      "SET SESSION sql_mode=(SELECT REPLACE(@@sql_mode,'ONLY_FULL_GROUP_BY',''))",
      () => {}
    );
  });
} else {
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = process.env.DB_PATH
    ? path.resolve(__dirname, '../../', process.env.DB_PATH)
    : process.env.VERCEL
      ? '/tmp/inventory.db'
      : path.resolve(__dirname, '../../data/inventory.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
}

function makeRunner(conn = null) {
  if (isMySql) {
    const execTarget = conn || mysqlPool;
    return {
      async queryAll(sql, params = []) {
        const [rows] = await execTarget.query(adaptSqlForMysql(sql), params);
        return rows;
      },
      async queryOne(sql, params = []) {
        const [rows] = await execTarget.query(adaptSqlForMysql(sql), params);
        return rows[0] || null;
      },
      async execute(sql, params = []) {
        const [res] = await execTarget.query(adaptSqlForMysql(sql), params);
        return {
          lastInsertRowid: res.insertId ?? null,
          insertId: res.insertId ?? null,
          changes: res.affectedRows ?? 0,
        };
      },
      async execRaw(sql) {
        await execTarget.query(sql);
      },
    };
  }

  return {
    async queryAll(sql, params = []) {
      return sqliteDb.prepare(sql).all(...params);
    },
    async queryOne(sql, params = []) {
      return sqliteDb.prepare(sql).get(...params) || null;
    },
    async execute(sql, params = []) {
      const info = sqliteDb.prepare(sql).run(...params);
      return {
        lastInsertRowid: Number(info.lastInsertRowid),
        insertId: Number(info.lastInsertRowid),
        changes: Number(info.changes ?? 0),
      };
    },
    async execRaw(sql) {
      sqliteDb.exec(sql);
    },
  };
}

const defaultRunner = makeRunner();

async function runInTransaction(fn) {
  if (isMySql) {
    const conn = await mysqlPool.getConnection();
    await conn.query(
      "SET SESSION sql_mode=(SELECT REPLACE(@@sql_mode,'ONLY_FULL_GROUP_BY',''))"
    );
    await conn.beginTransaction();
    try {
      const tx = makeRunner(conn);
      const result = await fn(tx);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(defaultRunner);
    sqliteDb.exec('COMMIT');
    return result;
  } catch (err) {
    sqliteDb.exec('ROLLBACK');
    throw err;
  }
}

async function initSchema() {
  if (isMySql) {
    const [existingTables] = await mysqlPool.query("SHOW TABLES LIKE 'notifications'");
    if (existingTables.length > 0) {
      return;
    }

    const statements = [
      `CREATE TABLE IF NOT EXISTS branches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(40) NOT NULL UNIQUE,
        name VARCHAR(150) NOT NULL,
        city VARCHAR(120) NOT NULL,
        address VARCHAR(255) DEFAULT '',
        phone VARCHAR(60) DEFAULT '',
        manager_name VARCHAR(150) DEFAULT '',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        email VARCHAR(191) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role ENUM('admin', 'staff') NOT NULL DEFAULT 'staff',
        branch_id INT NULL,
        avatar_color VARCHAR(20) DEFAULT '#6366f1',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_users_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS categories (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        description TEXT,
        color VARCHAR(20) DEFAULT '#6366f1',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS products (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_code VARCHAR(60) NOT NULL UNIQUE,
        barcode VARCHAR(80) NOT NULL UNIQUE,
        name VARCHAR(191) NOT NULL,
        category_id INT NULL,
        cost_price DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        selling_price DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        reorder_level INT NOT NULL DEFAULT 8,
        unit VARCHAR(40) DEFAULT 'pcs',
        supplier VARCHAR(150) DEFAULT '',
        description TEXT,
        image_url MEDIUMTEXT,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS branch_inventory (
        id INT AUTO_INCREMENT PRIMARY KEY,
        branch_id INT NOT NULL,
        product_id INT NOT NULL,
        quantity INT NOT NULL DEFAULT 0,
        last_restocked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_branch_product (branch_id, product_id),
        CONSTRAINT fk_bi_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        CONSTRAINT fk_bi_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS sales (
        id INT AUTO_INCREMENT PRIMARY KEY,
        receipt_number INT NOT NULL UNIQUE,
        branch_id INT NOT NULL,
        cashier_id INT NULL,
        customer_name VARCHAR(150) DEFAULT 'Walk-in Customer',
        customer_phone VARCHAR(60) DEFAULT '',
        payment_method VARCHAR(60) NOT NULL DEFAULT 'Cash',
        subtotal DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        discount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        tax DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        total_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        total_cost DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        total_profit DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        profit_margin DECIMAL(6,2) NOT NULL DEFAULT 0.00,
        notes TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_sales_branch FOREIGN KEY (branch_id) REFERENCES branches(id),
        CONSTRAINT fk_sales_cashier FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS sale_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        sale_id INT NOT NULL,
        product_id INT NOT NULL,
        product_code VARCHAR(60) NOT NULL,
        product_name VARCHAR(191) NOT NULL,
        quantity INT NOT NULL,
        unit_price DECIMAL(12,2) NOT NULL,
        unit_cost DECIMAL(12,2) NOT NULL,
        line_revenue DECIMAL(12,2) NOT NULL,
        line_cost DECIMAL(12,2) NOT NULL,
        line_profit DECIMAL(12,2) NOT NULL,
        CONSTRAINT fk_si_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
        CONSTRAINT fk_si_product FOREIGN KEY (product_id) REFERENCES products(id)
      )`,
      `CREATE TABLE IF NOT EXISTS stock_movements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        branch_id INT NOT NULL,
        product_id INT NOT NULL,
        user_id INT NULL,
        type ENUM('sale', 'restock', 'adjustment', 'transfer_in', 'transfer_out') NOT NULL,
        quantity_change INT NOT NULL,
        previous_qty INT NOT NULL,
        new_qty INT NOT NULL,
        reference VARCHAR(120) DEFAULT '',
        note TEXT,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_sm_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        CONSTRAINT fk_sm_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        CONSTRAINT fk_sm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        type ENUM('low_stock', 'out_of_stock', 'best_seller', 'new_sale', 'restock_recommended', 'system') NOT NULL,
        severity ENUM('warning', 'critical', 'info', 'success') NOT NULL DEFAULT 'info',
        title VARCHAR(191) NOT NULL,
        message TEXT NOT NULL,
        branch_id INT NULL,
        product_id INT NULL,
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_notif_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        CONSTRAINT fk_notif_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      )`,
    ];
    for (const stmt of statements) {
      await mysqlPool.query(stmt);
    }
    return;
  }

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      manager_name TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'staff')) DEFAULT 'staff',
      branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
      avatar_color TEXT DEFAULT '#6366f1',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT DEFAULT '',
      color TEXT DEFAULT '#6366f1',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_code TEXT UNIQUE NOT NULL,
      barcode TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      cost_price REAL NOT NULL CHECK(cost_price >= 0),
      selling_price REAL NOT NULL CHECK(selling_price >= 0),
      reorder_level INTEGER NOT NULL DEFAULT 8 CHECK(reorder_level >= 0),
      unit TEXT DEFAULT 'pcs',
      supplier TEXT DEFAULT '',
      description TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS branch_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0),
      last_restocked_at TEXT DEFAULT (datetime('now')),
      UNIQUE(branch_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number INTEGER UNIQUE NOT NULL,
      branch_id INTEGER NOT NULL REFERENCES branches(id),
      cashier_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT DEFAULT 'Walk-in Customer',
      customer_phone TEXT DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      tax REAL NOT NULL DEFAULT 0,
      total_revenue REAL NOT NULL DEFAULT 0,
      total_cost REAL NOT NULL DEFAULT 0,
      total_profit REAL NOT NULL DEFAULT 0,
      profit_margin REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_code TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      unit_price REAL NOT NULL,
      unit_cost REAL NOT NULL,
      line_revenue REAL NOT NULL,
      line_cost REAL NOT NULL,
      line_profit REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      type TEXT NOT NULL CHECK(type IN ('sale', 'restock', 'adjustment', 'transfer_in', 'transfer_out')),
      quantity_change INTEGER NOT NULL,
      previous_qty INTEGER NOT NULL,
      new_qty INTEGER NOT NULL,
      reference TEXT DEFAULT '',
      note TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('low_stock', 'out_of_stock', 'best_seller', 'new_sale', 'restock_recommended', 'system')),
      severity TEXT NOT NULL CHECK(severity IN ('warning', 'critical', 'info', 'success')) DEFAULT 'info',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      branch_id INTEGER REFERENCES branches(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
    CREATE INDEX IF NOT EXISTS idx_sales_branch ON sales(branch_id);
    CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
    CREATE INDEX IF NOT EXISTS idx_sale_items_product ON sale_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_branch_inv_lookup ON branch_inventory(branch_id, product_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read, created_at);
  `);
}

async function closeDb() {
  if (mysqlPool) {
    await mysqlPool.end();
  }
}

module.exports = {
  isMySql,
  dbDialect,
  queryAll: defaultRunner.queryAll,
  queryOne: defaultRunner.queryOne,
  execute: defaultRunner.execute,
  execRaw: defaultRunner.execRaw,
  runInTransaction,
  initSchema,
  closeDb,
};
