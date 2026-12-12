# StockIQ — Smart Inventory, Multi-Branch POS & Sales Intelligence Platform

**Live Application:** [https://stockiq-inventory-sales.vercel.app](https://stockiq-inventory-sales.vercel.app)  
**API Base URL:** `https://stockiq-inventory-sales.vercel.app/api`  
**GitHub Repository:** [Salozy-coder001/-Inventory_and_Sales_Management_System](https://github.com/Salozy-coder001/-Inventory_and_Sales_Management_System)  
**Capstone Submission & Wireframes Guide:** [docs/CAPSTONE_SUBMISSION.md](docs/CAPSTONE_SUBMISSION.md)

> **Capstone Narrative:** *Starts as an inventory tracker, grows into a smart business assistant, and evolves into a full business intelligence platform for SMEs.*

---

## 1. Project Proposal Summary

### Purpose & Problem Statement
Small and medium retail businesses, pharmacies, electronics stores, and multi-branch distributors often rely on disconnected spreadsheets or paper ledgers, causing stockouts, shrinkage, slow checkout, and blind pricing decisions. **StockIQ** provides a unified React + Node.js/Express + relational SQL system that automates branch stock deductions at POS, records immutable stock movement ledgers, computes real-time net profit margins, generates barcodes/QR codes, and forecasts inventory run-out and sales growth.

### Objectives & Target Users (RBAC Roles)
- **Branch Staff (`staff` role):** Execute multi-item POS sales, generate printable/PDF receipts, scan QR/barcodes for instant lookup, search inventory, and view branch stock alerts.
- **Administrator (`admin` role, accessed via restricted `/iq-vault-access` link):** Full product/category CRUD, branch management, inter-branch stock transfers, staff performance & management, supplier analytics, and revenue/profit forecasting.

---

## 2. Features & Project Scope

### Core & Business Intelligence Capabilities
- **Authentication & RBAC:** JWT authentication with `bcrypt` password hashing, `admin` vs `staff` permissions, and a restricted admin access gateway (`/iq-vault-access`) hidden from public navigation.
- **Multi-Branch Inventory & Product CRUD:** Manage SKUs across `Store A - Lagos`, `Store B - Enugu`, and `Store C - Abuja`, filter by category/stock status/branch, upload product imagery (`multer`), and record inter-branch stock transfers.
- **Point of Sale (POS) & Audit Trail:** Atomic checkout transactions deducting `branch_inventory`, calculating revenue/COGS/net profit/margin `%`, logging `+Added`, `-Sold`, `+Restocked`, and `Transfer` movements, and generating printable/PDF receipts (`jsPDF`).
- **Predictive Analytics & Notification Center:** Interactive Recharts visualizations, 30-day velocity run-out predictions, weighted sales forecasting, automated low-stock/best-seller alerts, and Excel (`.xlsx`) / PDF report exports.
- **Barcode & QR System + Mobile/Theme Polish:** Code128 barcodes (`JsBarcode`), QR codes (`qrcode`), Light/Dark theme switcher, and responsive layout down to compact Android screen widths (`>= 240px`).

---

## 3. System Architecture & Folder Structure

```text
Capstone Project 2/
├── vercel.json                        # Vercel Services routing (/api -> Backend, /* -> Frontend/client)
├── Frontend/client/                   # React + Vite + Tailwind CSS + Recharts SPA
│   └── src/
│       ├── pages/                     # Dashboard, POS, Products, Sales, Analytics, Lookup, Admin access
│       ├── components/                # Responsive layout, modals, barcode/QR, theme toggle
│       ├── context/                   # AuthContext, ThemeContext
│       └── services/                  # Axios/fetch API client
└── Backend/                           # Node.js + Express REST API + Relational SQL
    ├── server.js                      # Express app entry point
    ├── docs/
    │   ├── schema.mysql.sql           # MySQL 8+ DDL schema (9 tables) & sample SQL queries
    │   └── StockIQ.postman_collection.json
    ├── tests/
    │   └── api.smoke.test.mjs         # Automated CRUD, validation & RBAC tests
    └── src/
        ├── config/db.js               # Relational schema initializer & transaction runner
        ├── middleware/auth.js         # JWT authenticate & requireAdmin guards
        ├── routes/                    # auth, branches, categories, products, sales, analytics, notifications
        ├── services/                  # Predictive analytics & notification sync services
        └── seed.js                    # Realistic multi-branch seed data
```

---

## 4. Relational Database Design (9 Core Tables)

| Table | Primary Key | Key Relationships (Foreign Keys) |
| --- | --- | --- |
| `branches` | `id` | Unique `code`; referenced by `users`, `branch_inventory`, `sales`, `stock_movements`, `notifications` |
| `users` | `id` | Unique `email`; `branch_id -> branches.id` (`ON DELETE SET NULL`) |
| `categories` | `id` | Unique `name`; referenced by `products.category_id` |
| `products` | `id` | Unique `product_code`, `barcode`; `category_id -> categories.id` |
| `branch_inventory` | `id` | `branch_id -> branches.id`, `product_id -> products.id` (composite unique) |
| `sales` | `id` | Unique `receipt_number`; `branch_id -> branches.id`, `cashier_id -> users.id` |
| `sale_items` | `id` | `sale_id -> sales.id` (`ON DELETE CASCADE`), `product_id -> products.id` |
| `stock_movements` | `id` | `product_id -> products.id`, `branch_id -> branches.id`, `user_id -> users.id` |
| `notifications` | `id` | `branch_id -> branches.id`, `product_id -> products.id` |

### MySQL 8+ Driver & Dual-Mode Runtime
- **Native MySQL 8+ Runtime & Schema:** [`Backend/docs/schema.mysql.sql`](Backend/docs/schema.mysql.sql) defines all 9 tables, foreign keys, constraints, and sample inspection SQL queries for MySQL deployment. The backend [`Backend/src/config/db.js`](Backend/src/config/db.js) uses `mysql2/promise` automatically whenever `DATABASE_URL="mysql://..."` (or `MYSQL_HOST` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE`) is configured, creating the 9 tables and seeding initial multi-branch data into MySQL automatically.
- **Zero-Config Fallback (Current Vercel Live Demo):** When no external `DATABASE_URL` is configured in environment variables, [`Backend/src/config/db.js`](Backend/src/config/db.js) falls back to Node's built-in `node:sqlite` (`/tmp/inventory.db` on Vercel) so the live showcase boots without external DB provisioning. Attaching any managed MySQL 8+ database (`DATABASE_URL=mysql://...`) in Vercel switches `/api/health` (`database: "mysql"`) to persistent cloud MySQL immediately with zero code changes.

---

## 5. REST API Endpoints Reference

| Module | Method & Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| **Health** | `GET /api/health` | Public | API status check |
| **Auth** | `POST /api/auth/login`, `POST /api/auth/admin-login`, `POST /api/auth/register` | Public / Admin | Role-separated JWT authentication & registration |
| **Auth** | `GET /api/auth/me`, `GET /api/auth/users` | Auth / Admin | Current user & staff management |
| **Branches** | `GET / POST / PUT /api/branches` | Auth / Admin | Multi-branch management |
| **Categories** | `GET / POST / PUT / DELETE /api/categories` | Auth / Admin | Category CRUD |
| **Products** | `GET / POST / PUT / DELETE /api/products` | Auth / Admin | Product CRUD, SKU/barcode lookup & uploads |
| **Products** | `POST /api/products/restock`, `POST /api/products/transfer` | Auth / Admin | Branch restock & inter-branch transfer |
| **Sales** | `GET / POST /api/sales`, `GET /api/sales/:id` | Auth | Multi-item POS checkout & sales history |
| **Analytics** | `GET /api/analytics/dashboard`, `GET /api/analytics/alerts`, `GET /api/analytics/forecast`, `GET /api/analytics/insights` | Auth | Profit/margin KPIs, run-out velocity, insights & forecasting |
| **Notifications** | `GET /api/notifications`, `PATCH /api/notifications/:id/read` | Auth | Low-stock & sales alerts |

---

## 6. Local Setup & Environment Variables

1. **Configure Environment Files (never commit `.env`):**
   ```powershell
   copy Backend\.env.example Backend\.env
   ```
   Configure `JWT_SECRET`, `DB_PATH` (or `DATABASE_URL`), and optional `ADMIN_OWNER_EMAIL` / `ADMIN_OWNER_PASSWORD` in `Backend/.env`.

2. **Start Backend (`http://localhost:5000`):**
   ```powershell
   cd Backend
   npm install
   npm start
   ```

3. **Start Frontend (`http://localhost:5173`):**
   ```powershell
   cd Frontend/client
   npm install
   npm run dev
   ```

---

## 7. Testing & Postman Verification

- **Automated Backend Smoke Tests:**
  ```powershell
  cd Backend
  npm test
  ```
  Verifies `/api/health`, unauthorized guard (`401`), invalid login (`400`), staff RBAC (`403`), full Admin Product CRUD (`POST`/`PUT`/`DELETE`), and analytics overview.
- **Postman Collection:** Import [`Backend/docs/StockIQ.postman_collection.json`](Backend/docs/StockIQ.postman_collection.json).

---

## 8. Security & Academic Integrity Note

- All production secrets (`JWT_SECRET`, `ADMIN_OWNER_EMAIL`, `ADMIN_OWNER_PASSWORD`) are stored exclusively in environment variables (`.env` locally and encrypted Vercel Environment Variables in production) and excluded from version control via `.gitignore`.
- Sample demo accounts (`staff@stockiq.ng` / `enugu@stockiq.ng` / `abuja@stockiq.ng`, password `staff123`; `admin@stockiq.ng` / `admin123`) are provided strictly for classroom evaluation.

## Acknowledgments

Built with React, Vite, Tailwind CSS, Recharts, JsBarcode, qrcode, jsPDF, SheetJS (`xlsx`), Node.js, Express, `mysql2` / `node:sqlite`, `bcryptjs`, `jsonwebtoken`, `helmet`, and `multer`.
