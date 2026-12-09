# StockIQ — Smart Inventory & Sales Intelligence System

> **Capstone Narrative:** *Starts as an inventory tracker, grows into a smart business assistant, and evolves into a full business intelligence platform for SMEs.*

Target SMEs: Retail stores, pharmacies, mini supermarkets, electronics shops, fashion stores, and small distributors.

---

## 5-Phase Architecture & Implemented Capabilities

### Phase 1: Core Operations (MVP)
- **Authentication & RBAC:** JWT login/logout/registration with `Admin` and `Staff` roles (`Backend/src/routes/authRoutes.js`).
- **Product & Category Management:** Full CRUD, SKU/barcode search, and Multer product image uploads (`Backend/src/routes/productRoutes.js`, `categoryRoutes.js`).
- **Sales Recording (POS):** Multi-item cart, automatic branch stock deduction (`Stock Before → Stock After`), and sequential receipt generation (`Backend/src/routes/salesRoutes.js`).
- **Dashboard Overview:** Total Products, Total Categories, Revenue Today, and Current Inventory Value.

### Phase 2: Professional Business Features
- **Low Stock Intelligence:** Critical/warning stock badges with remaining units and reorder thresholds.
- **Sales Receipts:** Instant `Sale Completed` modal with **Print Receipt** and **Download PDF** (`jsPDF`).
- **Inventory Movements (Audit Logs):** Full ledger tracking `+Added`, `-Sold`, `+Restocked`, and inter-branch `Transfers`.
- **Multi-Criteria Sales Filters:** Filter by Date Range, Product, Category, Staff member, Branch, Receipt #, or Customer.

### Phase 3: Analytics Layer
- **Revenue & Profit Dashboard:** Revenue Today, This Week, This Month, COGS Cost, Net Profit (`Revenue − Cost`), and Profit Margin `%`.
- **Best Sellers & Slow-Moving Detection:** Highlights top revenue/unit products and flags slow-moving stock (`No sales in 30 days`).
- **Interactive Recharts Visualizations:** Daily Sales, Weekly Sales, Monthly Revenue, Top Products, Category Performance, Inventory Value, and Profit & Margin Trends.

### Phase 4: Smart Features
- **Inventory Run-Out Prediction:** Computes 30-day average daily sales velocity to predict `Estimated Run-Out: X days`.
- **Sales Forecasting:** Weighted moving average + linear regression projecting `Expected Sales Next Week` and `Expected Revenue Next Month`.
- **Smart Recommendations:** Actionable restock alerts (`Recommended Action: Restock ... — Projected shortage in X days`).
- **Automated Notification Center:** Bell alerts for `Low Stock Alert`, `Product Out of Stock`, `Restock Recommended`, `New Sale Recorded`, and `Best Seller This Week`.

### Phase 5: Enterprise Showcase
- **Barcode & QR Product System:** Auto-generated Code128 barcodes (`JsBarcode`) and QR codes (`qrcode`) with printable labels and a dedicated **QR / Barcode Lookup** page (`/lookup`).
- **Multi-Branch Support:** Separate inventory tracking and inter-branch stock transfers across `Store A - Lagos`, `Store B - Enugu`, and `Store C - Abuja`.
- **Staff Performance Tracking:** Tracks sales revenue, transaction count, units sold, and profit per staff member.
- **Exportable Reports:** One-click **Excel (`.xlsx`)** and **PDF** report exports across Dashboard, Inventory, and Sales History.
- **Light & Dark Mode:** Full theme toggle persisted across sessions.

---

## Quick Start

### 1. Start Backend (`http://localhost:5000`)
```bash
cd Backend
npm install
node src/seed.js --force   # Optional: reset & seed realistic multi-branch data
npm start
```

### 2. Start Frontend (`http://localhost:5173`)
```bash
cd Frontend/client
npm install
npm run dev
```

### Demo Accounts
- **Admin:** `admin@stockiq.ng` / `admin123`
- **Staff (Lagos):** `staff@stockiq.ng` / `staff123`
- **Staff (Enugu):** `enugu@stockiq.ng` / `staff123`
- **Staff (Abuja):** `abuja@stockiq.ng` / `staff123`
