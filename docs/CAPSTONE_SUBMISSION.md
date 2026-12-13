# StockIQ — TECH4YOUTH Capstone Project Submission Guide

This document satisfies Deliverables **1, 2, 3, 4, 12, and 13** of the **TECH4YOUTH Capstone Project Handbook** for **StockIQ**.

---

## 1. Project Proposal (Deliverable #1)

- **Application Name:** StockIQ — Smart Inventory, Multi-Branch POS & Sales Intelligence Platform
- **Purpose:** Empower retail shops, pharmacies, mini supermarkets, electronics dealers, and multi-branch SMEs to manage multi-location stock, process POS sales, track profit margins, forecast restock dates, and audit every movement in real time.
- **Problem Statement:** Growing SMEs in Nigeria and emerging markets frequently manage inventory and daily sales in disconnected notebooks or static spreadsheets, leading to unrecorded stock shrinkage, unexpected stockouts on high-velocity products, slow checkout without receipts, and zero visibility into true net profit (`Revenue - COGS`).
- **Core Objectives:**
  1. Provide secure role-based access (`staff` for POS & store operations; `admin` via restricted `/iq-vault-access` for catalog CRUD, transfers, and staff oversight).
  2. Enforce transactional branch inventory updates at checkout (`Stock Before -> Stock After` audit trail).
  3. Compute real-time revenue, cost, net profit, and margin `%`, plus 30-day sales velocity run-out predictions and linear regression forecasts.
  4. Generate Code128 barcodes, QR codes, printable/PDF receipts, and `.xlsx` / `.pdf` business reports.
- **Target Users:** Store Cashiers/Staff, Branch Managers, and Retail/SME Business Owners (Admins).

---

## 2. Features & Project Scope (Deliverable #2)

- **Included Scope:** Multi-branch inventory (`Store A - Lagos`, `Store B - Enugu`, `Store C - Abuja`), Category & Product CRUD with image uploads, POS cart checkout with sequential receipt numbers, Sales History filters, QR/Barcode Lookup (`/lookup`), Stock Movement Ledger, Predictive Stockout Alerts & Sales Forecast, Automated Notification Center, Excel & PDF exports, Staff Management, Light/Dark mode, and responsive mobile-to-desktop layout (`>= 240px`).
- **Out of Scope / Known Limitations:** External payment gateway settlement (Cash/POS/Transfer recorded as tender types). Production Vercel persists all core records in **TiDB Cloud MySQL 8+** (`DATABASE_URL`), while local development without `DATABASE_URL` falls back automatically to `node:sqlite`.

---

## 3. Wireframes & Screen Architecture (Deliverable #3)

### Desktop Split Login (`/login`) & Mobile Login View
```text
Desktop (>= 901px)                         Mobile (<= 900px)
+--------------------+------------------+  +------------------------+
| StockIQ Hero       | [Dark Mode]      |  | [Logo] StockIQ   [Dark]|
| Headline + Summary | Welcome Back     |  | Welcome Back           |
| [Alerts] [Margin]  | [Email Input]    |  | [Email Input]          |
| [Branch] [PDF]     | [Password Input] |  | [Password Input]       |
|                    | [Sign In]        |  | [Sign In]              |
+--------------------+------------------+  +------------------------+
```

### Main Workspace Layout (`/`, `/pos`, `/inventory`, `/sales`, `/lookup`, `/branches`, `/users`, `/notifications`)
```text
+-------------+-------------------------------------------------------+
| Sidebar Nav | Topbar: [Branch Filter v] [Theme] [Alerts (Badge)]   |
| - Dashboard +-------------------------------------------------------+
| - POS Sale  | KPI Row: [Products] [Stock Value] [Revenue] [Profit] |
| - Inventory +-------------------------------------------------------+
| - Lookup    | Charts: [Daily/Monthly Sales]  | [Best Sellers]       |
| - Sales     | Table / Action Cards + Export (PDF / XLSX)            |
+-------------+-------------------------------------------------------+
```

---

## 4. Relational Database ER Diagram & Relationships (Deliverable #4)

```mermaid
erDiagram
    BRANCHES ||--o{ USERS : assigns
    BRANCHES ||--o{ BRANCH_INVENTORY : holds
    BRANCHES ||--o{ SALES : records
    BRANCHES ||--o{ STOCK_MOVEMENTS : tracks
    CATEGORIES ||--o{ PRODUCTS : classifies
    PRODUCTS ||--o{ BRANCH_INVENTORY : stocked_in
    PRODUCTS ||--o{ SALE_ITEMS : sold_in
    PRODUCTS ||--o{ STOCK_MOVEMENTS : logged_in
    USERS ||--o{ SALES : cashiers
    USERS ||--o{ STOCK_MOVEMENTS : performs
    SALES ||--|{ SALE_ITEMS : contains
```

See [Backend/docs/schema.mysql.sql](../Backend/docs/schema.mysql.sql) for complete MySQL 8+ `CREATE TABLE` DDL with primary keys, foreign keys, and constraints.

---

## 5. Short Technical Summary & Request Flow (Deliverable #12 & Section 12)

1. **Frontend -> Backend Request Flow:** React components call `api` (`Frontend/client/src/api/client.js`, Axios) which automatically attaches `Authorization: Bearer <stockiq_token>` from `localStorage`. On `401`, expired credentials are cleared and the user is redirected to `/login`.
2. **Backend Validation & Database Writes:** Express routers (`Backend/src/routes/*.js`) authenticate JWT tokens via `authenticate` (`Backend/src/middleware/auth.js`), enforce admin-only operations with `requireAdmin`, validate inputs (`400`/`404`/`409` responses), and execute atomic SQL transactions (`runInTransaction` in `Backend/src/config/db.js`).
3. **Key Sample SQL Queries (for Instructor Review):**
   ```sql
   -- 1) Identify low-stock items by branch
   SELECT b.name AS branch, p.name AS product, bi.quantity, p.reorder_level
   FROM branch_inventory bi
   JOIN branches b ON b.id = bi.branch_id
   JOIN products p ON p.id = bi.product_id
   WHERE p.is_active = 1 AND bi.quantity <= p.reorder_level;

   -- 2) Calculate revenue and net profit per branch
   SELECT b.name AS branch, COUNT(s.id) AS orders,
          SUM(s.total_revenue) AS total_revenue,
          SUM(s.total_profit) AS total_profit
   FROM sales s
   JOIN branches b ON b.id = s.branch_id
   GROUP BY b.id, b.name
   ORDER BY total_revenue DESC;
   ```
