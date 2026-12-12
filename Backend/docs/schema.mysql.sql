-- StockIQ Relational MySQL 8+ Database Schema (9 Core Tables)
-- Matches Backend/src/config/db.js & Backend/src/seed.js verbatim.
-- Run in MySQL client: SOURCE Backend/docs/schema.mysql.sql;

CREATE DATABASE IF NOT EXISTS stockiq CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE stockiq;

CREATE TABLE IF NOT EXISTS branches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  city VARCHAR(120) NOT NULL,
  address VARCHAR(255) DEFAULT '',
  phone VARCHAR(60) DEFAULT '',
  manager_name VARCHAR(150) DEFAULT '',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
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
);

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  description TEXT,
  color VARCHAR(20) DEFAULT '#6366f1',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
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
);

CREATE TABLE IF NOT EXISTS branch_inventory (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity INT NOT NULL DEFAULT 0,
  last_restocked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_branch_product (branch_id, product_id),
  CONSTRAINT fk_bi_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
  CONSTRAINT fk_bi_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sales (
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
);

CREATE TABLE IF NOT EXISTS sale_items (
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
);

CREATE TABLE IF NOT EXISTS stock_movements (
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
);

CREATE TABLE IF NOT EXISTS notifications (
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
);

-- Example Inspection Queries for Capstone Review:
-- 1) Low-stock products across branches:
-- SELECT b.name AS branch, p.name AS product, bi.quantity, p.reorder_level
-- FROM branch_inventory bi
-- JOIN branches b ON b.id = bi.branch_id
-- JOIN products p ON p.id = bi.product_id
-- WHERE p.is_active = 1 AND bi.quantity <= p.reorder_level
-- ORDER BY bi.quantity ASC;
--
-- 2) Revenue and net profit by branch:
-- SELECT b.name AS branch, COUNT(s.id) AS orders,
--        SUM(s.total_revenue) AS revenue, SUM(s.total_profit) AS profit
-- FROM sales s
-- JOIN branches b ON b.id = s.branch_id
-- GROUP BY b.id, b.name
-- ORDER BY revenue DESC;
