const bcrypt = require('bcryptjs');
const { isMySql, queryOne, execute, runInTransaction, initSchema } = require('./config/db');
const { syncAutomatedNotifications } = require('./services/notificationService');

function formatSqlDatetime(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

async function ensureOwnerAdminUser() {
  const ownerEmail = String(process.env.ADMIN_OWNER_EMAIL || '').trim().toLowerCase();
  const ownerPassword = String(process.env.ADMIN_OWNER_PASSWORD || '').trim();
  if (!ownerEmail || !ownerPassword) return;

  const existing = await queryOne(
    'SELECT id, role, password_hash, is_active FROM users WHERE lower(email) = lower(?)',
    [ownerEmail]
  );
  if (
    existing &&
    existing.role === 'admin' &&
    existing.is_active &&
    bcrypt.compareSync(ownerPassword, existing.password_hash)
  ) {
    return;
  }

  const hash = bcrypt.hashSync(ownerPassword, 10);
  if (existing) {
    await execute("UPDATE users SET password_hash = ?, role = 'admin', is_active = 1 WHERE id = ?", [
      hash,
      existing.id,
    ]);
  } else {
    const firstBranch = await queryOne('SELECT id FROM branches ORDER BY id ASC LIMIT 1');
    await execute(
      `INSERT INTO users (name, email, password_hash, role, branch_id, avatar_color)
       VALUES (?, ?, ?, 'admin', ?, '#6366f1')`,
      ['Platform Administrator', ownerEmail, hash, firstBranch ? firstBranch.id : null]
    );
  }
}

async function seedDatabase(force = false) {
  const countRow = await queryOne('SELECT COUNT(*) AS cnt FROM branches');
  const existingBranches = Number(countRow?.cnt || 0);
  if (existingBranches > 0 && !force) {
    await ensureOwnerAdminUser();
    return false;
  }

  await runInTransaction(async (tx) => {
    if (force) {
      await tx.execute('DELETE FROM notifications');
      await tx.execute('DELETE FROM stock_movements');
      await tx.execute('DELETE FROM sale_items');
      await tx.execute('DELETE FROM sales');
      await tx.execute('DELETE FROM branch_inventory');
      await tx.execute('DELETE FROM products');
      await tx.execute('DELETE FROM categories');
      await tx.execute('DELETE FROM users');
      await tx.execute('DELETE FROM branches');
      if (!isMySql) {
        await tx.execute('DELETE FROM sqlite_sequence');
      }
    }

    // 1. Branches
    const insertBranchSql = `INSERT INTO branches (code, name, city, address, phone, manager_name)
       VALUES (?, ?, ?, ?, ?, ?)`;
    const b1 = (
      await tx.execute(insertBranchSql, [
        'STR-LAG',
        'Store A - Lagos',
        'Lagos',
        '24 Adeola Odeku St, Victoria Island, Lagos',
        '+234 803 412 8801',
        'Chidi Okonkwo',
      ])
    ).lastInsertRowid;
    const b2 = (
      await tx.execute(insertBranchSql, [
        'STR-ENU',
        'Store B - Enugu',
        'Enugu',
        '12 Rangers Avenue, Independence Layout, Enugu',
        '+234 806 219 4410',
        'Adaeze Nwosu',
      ])
    ).lastInsertRowid;
    const b3 = (
      await tx.execute(insertBranchSql, [
        'STR-ABJ',
        'Store C - Abuja',
        'Abuja',
        '88 Aminu Kano Crescent, Wuse II, Abuja',
        '+234 809 773 1920',
        'Ibrahim Musa',
      ])
    ).lastInsertRowid;

    // 2. Users
    const adminHash = bcrypt.hashSync('admin123', 10);
    const staffHash = bcrypt.hashSync('staff123', 10);
    const insertUserSql = `INSERT INTO users (name, email, password_hash, role, branch_id, avatar_color)
       VALUES (?, ?, ?, ?, ?, ?)`;
    const adminId = (
      await tx.execute(insertUserSql, [
        'Tunde Adeyemi',
        'admin@stockiq.ng',
        adminHash,
        'admin',
        b1,
        '#6366f1',
      ])
    ).lastInsertRowid;
    const staffLagosId = (
      await tx.execute(insertUserSql, [
        'Ngozi Eze',
        'staff@stockiq.ng',
        staffHash,
        'staff',
        b1,
        '#0ea5e9',
      ])
    ).lastInsertRowid;
    const staffEnuguId = (
      await tx.execute(insertUserSql, [
        'Kelechi Okafor',
        'enugu@stockiq.ng',
        staffHash,
        'staff',
        b2,
        '#10b981',
      ])
    ).lastInsertRowid;
    const staffAbujaId = (
      await tx.execute(insertUserSql, [
        'Amina Bello',
        'abuja@stockiq.ng',
        staffHash,
        'staff',
        b3,
        '#f59e0b',
      ])
    ).lastInsertRowid;

    // 3. Categories
    const insertCatSql = `INSERT INTO categories (name, description, color) VALUES (?, ?, ?)`;
    const catLaptops = (
      await tx.execute(insertCatSql, [
        'Laptops & PCs',
        'Business notebooks, ultrabooks, and desktop workstations',
        '#6366f1',
      ])
    ).lastInsertRowid;
    const catAccessories = (
      await tx.execute(insertCatSql, [
        'Accessories & Peripherals',
        'Keyboards, mice, docking hubs, and monitors',
        '#0ea5e9',
      ])
    ).lastInsertRowid;
    const catNetworking = (
      await tx.execute(insertCatSql, [
        'Networking',
        'Enterprise routers, switches, and structured cabling',
        '#10b981',
      ])
    ).lastInsertRowid;
    const catPhones = (
      await tx.execute(insertCatSql, [
        'Smartphones & Tablets',
        'Flagship smartphones and enterprise tablets',
        '#ec4899',
      ])
    ).lastInsertRowid;
    const catPrinters = (
      await tx.execute(insertCatSql, [
        'Printers & Office',
        'InkTank printers, laser toners, and office supplies',
        '#f59e0b',
      ])
    ).lastInsertRowid;
    const catPower = (
      await tx.execute(insertCatSql, [
        'Power & Storage',
        'UPS backups, NVMe SSDs, and external storage',
        '#8b5cf6',
      ])
    ).lastInsertRowid;

    // 4. Products (Nigerian Naira realistic pricing)
    const productDefs = [
      {
        code: 'LAP001',
        barcode: 'SIQ-LAP001',
        name: 'HP Laptop',
        cat: catLaptops,
        cost: 270000,
        price: 425000,
        reorder: 8,
        unit: 'pcs',
        supplier: 'HP Nigeria Authorized Dist.',
        desc: 'HP EliteBook 840 G9, Core i7, 16GB RAM, 512GB SSD',
        stocks: [5, 11, 9], // Store A Lagos = 5 -> predictive ~4 days left!
      },
      {
        code: 'KEY002',
        barcode: 'SIQ-KEY002',
        name: 'Wireless Keyboard',
        cat: catAccessories,
        cost: 12000,
        price: 22500,
        reorder: 10,
        unit: 'pcs',
        supplier: 'Logitech West Africa',
        desc: 'Compact Bluetooth & 2.4GHz Wireless Keyboard',
        stocks: [28, 19, 22], // Slow moving: no sales in last 30 days
      },
      {
        code: 'LAP002',
        barcode: 'SIQ-LAP002',
        name: 'Dell Latitude 5430',
        cat: catLaptops,
        cost: 295000,
        price: 440000,
        reorder: 6,
        unit: 'pcs',
        supplier: 'Dell Technologies Partner',
        desc: '14-inch FHD Business Laptop, Core i5, 16GB RAM',
        stocks: [14, 7, 12],
      },
      {
        code: 'LAP003',
        barcode: 'SIQ-LAP003',
        name: 'Lenovo ThinkPad X1',
        cat: catLaptops,
        cost: 420000,
        price: 610000,
        reorder: 5,
        unit: 'pcs',
        supplier: 'Lenovo Enterprise NG',
        desc: 'ThinkPad X1 Carbon Gen 11 Ultrabook',
        stocks: [9, 4, 6],
      },
      {
        code: 'MOU001',
        barcode: 'SIQ-MOU001',
        name: 'Logitech MX Master 3S',
        cat: catAccessories,
        cost: 38000,
        price: 62000,
        reorder: 10,
        unit: 'pcs',
        supplier: 'Logitech West Africa',
        desc: 'Ergonomic Wireless Performance Mouse',
        stocks: [18, 12, 5],
      },
      {
        code: 'MON001',
        barcode: 'SIQ-MON001',
        name: 'Samsung 27" IPS Monitor',
        cat: catAccessories,
        cost: 115000,
        price: 175000,
        reorder: 6,
        unit: 'pcs',
        supplier: 'Samsung Electronics NG',
        desc: '27-inch QHD Borderless Office Display',
        stocks: [11, 8, 10],
      },
      {
        code: 'NET001',
        barcode: 'SIQ-NET001',
        name: 'TP-Link Wi-Fi 6 Router',
        cat: catNetworking,
        cost: 32000,
        price: 54000,
        reorder: 10,
        unit: 'pcs',
        supplier: 'TP-Link West Africa',
        desc: 'AX3000 Dual-Band Gigabit Wi-Fi 6 Router',
        stocks: [22, 6, 15],
      },
      {
        code: 'NET002',
        barcode: 'SIQ-NET002',
        name: 'Cat6 Ethernet Cable 30m',
        cat: catNetworking,
        cost: 6500,
        price: 13500,
        reorder: 12,
        unit: 'roll',
        supplier: 'D-Link Supplies',
        desc: 'Shielded Gigabit Copper Patch Cable 30m',
        stocks: [24, 0, 14], // Out of stock at Store B - Enugu!
      },
      {
        code: 'PHN001',
        barcode: 'SIQ-PHN001',
        name: 'iPhone 15 Pro 256GB',
        cat: catPhones,
        cost: 780000,
        price: 1050000,
        reorder: 4,
        unit: 'pcs',
        supplier: 'iStore Direct',
        desc: 'Titanium Natural 256GB Factory Unlocked',
        stocks: [7, 3, 5],
      },
      {
        code: 'PRT001',
        barcode: 'SIQ-PRT001',
        name: 'Epson EcoTank L3250',
        cat: catPrinters,
        cost: 135000,
        price: 205000,
        reorder: 6,
        unit: 'pcs',
        supplier: 'Epson Africa',
        desc: 'Wi-Fi All-in-One InkTank Color Printer',
        stocks: [9, 6, 4],
      },
      {
        code: 'PRT002',
        barcode: 'SIQ-PRT002',
        name: 'Canon Laser Toner 057',
        cat: catPrinters,
        cost: 28000,
        price: 49000,
        reorder: 10,
        unit: 'box',
        supplier: 'Canon Office NG',
        desc: 'High-Yield Original Black Toner Cartridge',
        stocks: [19, 14, 11],
      },
      {
        code: 'PWR001',
        barcode: 'SIQ-PWR001',
        name: 'APC Smart-UPS 1500VA',
        cat: catPower,
        cost: 145000,
        price: 220000,
        reorder: 5,
        unit: 'pcs',
        supplier: 'Schneider Electric NG',
        desc: 'Line-Interactive Surge & Battery Backup UPS',
        stocks: [6, 5, 8],
      },
      {
        code: 'STR001',
        barcode: 'SIQ-STR001',
        name: 'Samsung 1TB NVMe SSD',
        cat: catPower,
        cost: 42000,
        price: 72000,
        reorder: 10,
        unit: 'pcs',
        supplier: 'Samsung Electronics NG',
        desc: '990 PRO PCIe 4.0 M.2 Internal SSD',
        stocks: [20, 15, 16],
      },
      {
        code: 'ACC001',
        barcode: 'SIQ-ACC001',
        name: 'USB-C 8-in-1 Multiport Hub',
        cat: catAccessories,
        cost: 14000,
        price: 28000,
        reorder: 12,
        unit: 'pcs',
        supplier: 'Anker Distributors',
        desc: '4K HDMI, PD 100W, Gigabit Ethernet & SD Reader',
        stocks: [32, 21, 19],
      },
    ];

    const insertProdSql = `INSERT INTO products
       (product_code, barcode, name, category_id, cost_price, selling_price, reorder_level, unit, supplier, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const insertInvSql = `INSERT INTO branch_inventory (branch_id, product_id, quantity) VALUES (?, ?, ?)`;

    const productMap = {};
    const branchesList = [b1, b2, b3];

    for (const p of productDefs) {
      const pid = (
        await tx.execute(insertProdSql, [
          p.code,
          p.barcode,
          p.name,
          p.cat,
          p.cost,
          p.price,
          p.reorder,
          p.unit,
          p.supplier,
          p.desc,
        ])
      ).lastInsertRowid;

      productMap[p.code] = { ...p, id: pid };
      for (let idx = 0; idx < branchesList.length; idx += 1) {
        await tx.execute(insertInvSql, [branchesList[idx], pid, p.stocks[idx]]);
      }
    }

    // 5. Generate realistic historical sales over past 175 days up to today
    const insertSaleSql = `INSERT INTO sales
       (receipt_number, branch_id, cashier_id, customer_name, customer_phone, payment_method,
        subtotal, discount, tax, total_revenue, total_cost, total_profit, profit_margin, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const insertSaleItemSql = `INSERT INTO sale_items
       (sale_id, product_id, product_code, product_name, quantity, unit_price, unit_cost, line_revenue, line_cost, line_profit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const customers = [
      'Dangote Logistics Ltd',
      'Zenith Tech Hub',
      'Adebayo Holdings',
      'Chukwuemeka & Sons',
      'FirstWave Consulting',
      'Kano Digital Labs',
      'Olumide Bakare',
      'Nneka Peters',
      'Walk-in Customer',
      'Apex Engineering NG',
      'Gracefield Academy',
      'Femi Otedola Ventures',
    ];
    const payments = ['Bank Transfer', 'Card', 'POS', 'Cash'];
    const cashiersByBranch = {
      [b1]: staffLagosId,
      [b2]: staffEnuguId,
      [b3]: staffAbujaId,
    };

    let receiptNum = 1001;
    const now = new Date();

    async function recordHistoricalSale(daysAgo, hour, branchId, itemsSpec, customerIdx, payIdx) {
      const dt = new Date(now);
      dt.setDate(dt.getDate() - daysAgo);
      dt.setHours(hour, (receiptNum * 7) % 59, (receiptNum * 13) % 59, 0);
      const createdAt = formatSqlDatetime(dt);

      let subtotal = 0;
      let totalCost = 0;
      const lines = [];
      for (const spec of itemsSpec) {
        const prod = productMap[spec.code];
        const qty = spec.qty;
        const rev = prod.price * qty;
        const cost = prod.cost * qty;
        subtotal += rev;
        totalCost += cost;
        lines.push({
          prod,
          qty,
          rev,
          cost,
          profit: rev - cost,
        });
      }

      const profit = subtotal - totalCost;
      const margin = subtotal > 0 ? Number(((profit / subtotal) * 100).toFixed(1)) : 0;

      const saleId = (
        await tx.execute(insertSaleSql, [
          receiptNum,
          branchId,
          cashiersByBranch[branchId] || adminId,
          customers[customerIdx % customers.length],
          `+234 80${(receiptNum % 9) + 1} ${String(100 + (receiptNum % 899))} ${String(1000 + (receiptNum % 8999))}`,
          payments[payIdx % payments.length],
          subtotal,
          0,
          0,
          subtotal,
          totalCost,
          profit,
          margin,
          '',
          createdAt,
        ])
      ).lastInsertRowid;

      for (const l of lines) {
        await tx.execute(insertSaleItemSql, [
          saleId,
          l.prod.id,
          l.prod.code,
          l.prod.name,
          l.qty,
          l.prod.price,
          l.prod.cost,
          l.rev,
          l.cost,
          l.profit,
        ]);
      }

      receiptNum += 1;
    }

    // Older sales (days 175 down to 35): includes Wireless Keyboard (KEY002) so it has historical sales
    // but ZERO sales in last 30 days -> Slow Moving Product insight!
    for (let day = 170; day >= 36; day -= 3) {
      const branchOrder = day % 3 === 0 ? b1 : day % 3 === 1 ? b2 : b3;
      const combo = [];
      if (day % 2 === 0) combo.push({ code: 'LAP002', qty: 1 });
      if (day % 6 === 0) combo.push({ code: 'KEY002', qty: 2 });
      if (day % 4 === 0) combo.push({ code: 'NET001', qty: 2 });
      if (day % 5 === 0) combo.push({ code: 'PRT001', qty: 1 });
      if (day % 7 === 0) combo.push({ code: 'MON001', qty: 1 });
      if (combo.length === 0) combo.push({ code: 'ACC001', qty: 3 }, { code: 'STR001', qty: 1 });
      await recordHistoricalSale(day, 10 + (day % 7), branchOrder, combo, day, day + 1);

      // Extra growing volume in months -2 and -1
      if (day < 95) {
        await recordHistoricalSale(
          day,
          15,
          b1,
          [
            { code: 'LAP001', qty: 1 },
            { code: 'MOU001', qty: 2 },
          ],
          day + 3,
          day
        );
      }
      if (day < 65) {
        await recordHistoricalSale(
          day,
          12,
          b3,
          [
            { code: 'PWR001', qty: 1 },
            { code: 'STR001', qty: 2 },
          ],
          day + 5,
          day + 2
        );
      }
    }

    // Recent 30 days (days 29 down to 0): High velocity for HP Laptop (LAP001) at Store A - Lagos
    // ~36 units of LAP001 sold in Lagos over last 30d => avg 1.2/day => stock 5 / 1.2 ≈ 4 days!
    // NEVER sell KEY002 here so Wireless Keyboard has 0 sales in last 30 days!
    for (let day = 29; day >= 1; day--) {
      // Lagos HP Laptop steady sales (~1-2 per day)
      const hpQty = day % 5 === 0 ? 2 : 1;
      const lagosItems = [{ code: 'LAP001', qty: hpQty }];
      if (day % 2 === 0) lagosItems.push({ code: 'ACC001', qty: 2 });
      if (day % 3 === 0) lagosItems.push({ code: 'STR001', qty: 1 });
      if (day % 7 === 0) lagosItems.push({ code: 'PHN001', qty: 1 });
      await recordHistoricalSale(day, 11 + (day % 5), b1, lagosItems, day, day);

      // Enugu sales
      if (day % 2 === 1) {
        await recordHistoricalSale(
          day,
          14,
          b2,
          [
            { code: 'NET001', qty: 2 },
            { code: 'PRT002', qty: 2 },
            ...(day % 5 === 1 ? [{ code: 'LAP002', qty: 1 }] : []),
          ],
          day + 2,
          day + 1
        );
      }

      // Abuja sales
      if (day % 2 === 0) {
        await recordHistoricalSale(
          day,
          16,
          b3,
          [
            { code: 'MOU001', qty: 3 },
            { code: 'MON001', qty: 1 },
            ...(day % 6 === 0 ? [{ code: 'LAP003', qty: 1 }] : []),
          ],
          day + 4,
          day + 3
        );
      }

      // Extra high-value B2B orders in last 14 days
      if (day <= 14 && day % 3 === 0) {
        await recordHistoricalSale(
          day,
          13,
          b1,
          [
            { code: 'LAP001', qty: 2 },
            { code: 'PWR001', qty: 1 },
            { code: 'PRT001', qty: 1 },
          ],
          day + 7,
          0
        );
      }
    }

    // Today's sales (day 0)
    await recordHistoricalSale(
      0,
      9,
      b1,
      [
        { code: 'LAP001', qty: 1 },
        { code: 'ACC001', qty: 2 },
      ],
      1,
      0
    );
    await recordHistoricalSale(
      0,
      11,
      b3,
      [
        { code: 'MOU001', qty: 2 },
        { code: 'STR001', qty: 1 },
      ],
      4,
      1
    );

    // Seed initial stock movement entries for audit history
    const insertMoveSql = `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note, created_at)
       VALUES (?, ?, ?, 'restock', ?, 0, ?, ?, 'Initial warehouse stock allocation', ?)`;
    const initTime = formatSqlDatetime(new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000));
    for (const p of productDefs) {
      const prod = productMap[p.code];
      for (let idx = 0; idx < branchesList.length; idx += 1) {
        if (p.stocks[idx] > 0) {
          await tx.execute(insertMoveSql, [
            branchesList[idx],
            prod.id,
            adminId,
            p.stocks[idx],
            p.stocks[idx],
            `INIT-${p.code}`,
            initTime,
          ]);
        }
      }
    }
  });

  await ensureOwnerAdminUser();
  await syncAutomatedNotifications();
  return true;
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  initSchema()
    .then(() => seedDatabase(force))
    .then((ran) => {
      console.log(
        ran ? 'Database seeded successfully.' : 'Database already contains data. Pass --force to reset.'
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
