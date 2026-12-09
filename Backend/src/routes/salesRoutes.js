const express = require('express');
const { db, runInTransaction } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { syncAutomatedNotifications } = require('../services/notificationService');

const router = express.Router();

router.get('/staff-list', authenticate, (req, res) => {
  const staff = db
    .prepare('SELECT id, name, role FROM users WHERE is_active = 1 ORDER BY name ASC')
    .all();
  res.json({ staff });
});

router.get('/', authenticate, (req, res) => {
  const { branchId, staffId, productId, categoryId, dateFrom, dateTo, search, limit = 100 } = req.query;
  const conditions = ['1=1'];
  const params = [];

  if (branchId) {
    conditions.push('s.branch_id = ?');
    params.push(Number(branchId));
  }
  if (staffId) {
    conditions.push('s.cashier_id = ?');
    params.push(Number(staffId));
  }
  if (dateFrom) {
    conditions.push('date(s.created_at) >= date(?)');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('date(s.created_at) <= date(?)');
    params.push(dateTo);
  }
  if (productId) {
    conditions.push('EXISTS (SELECT 1 FROM sale_items si2 WHERE si2.sale_id = s.id AND si2.product_id = ?)');
    params.push(Number(productId));
  }
  if (categoryId) {
    conditions.push(
      'EXISTS (SELECT 1 FROM sale_items si3 JOIN products p3 ON p3.id = si3.product_id WHERE si3.sale_id = s.id AND p3.category_id = ?)'
    );
    params.push(Number(categoryId));
  }
  if (search && search.trim()) {
    const term = `%${search.trim()}%`;
    conditions.push(
      '(CAST(s.receipt_number AS TEXT) LIKE ? OR s.customer_name LIKE ? OR s.payment_method LIKE ? OR EXISTS (SELECT 1 FROM sale_items si4 WHERE si4.sale_id = s.id AND (si4.product_name LIKE ? OR si4.product_code LIKE ?)))'
    );
    params.push(term, term, term, term, term);
  }

  const safeLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 100));
  const where = conditions.join(' AND ');
  params.push(safeLimit);

  const sales = db
    .prepare(
      `SELECT
        s.*,
        b.name AS branch_name,
        b.city AS branch_city,
        u.name AS cashier_name,
        (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS item_count,
        (SELECT COALESCE(SUM(si.quantity), 0) FROM sale_items si WHERE si.sale_id = s.id) AS total_units
       FROM sales s
       JOIN branches b ON b.id = s.branch_id
       LEFT JOIN users u ON u.id = s.cashier_id
       WHERE ${where}
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ?`
    )
    .all(...params);

  res.json({ sales });
});

router.get('/:id', authenticate, (req, res) => {
  const id = Number(req.params.id);
  const sale = db
    .prepare(
      `SELECT
        s.*,
        b.name AS branch_name,
        b.code AS branch_code,
        b.city AS branch_city,
        b.address AS branch_address,
        b.phone AS branch_phone,
        u.name AS cashier_name
       FROM sales s
       JOIN branches b ON b.id = s.branch_id
       LEFT JOIN users u ON u.id = s.cashier_id
       WHERE s.id = ? OR s.receipt_number = ?`
    )
    .get(id, id);

  if (!sale) {
    return res.status(404).json({ error: 'Receipt / Sale not found' });
  }

  const items = db
    .prepare(
      `SELECT si.*, p.barcode
       FROM sale_items si
       LEFT JOIN products p ON p.id = si.product_id
       WHERE si.sale_id = ?`
    )
    .all(sale.id);

  res.json({ sale: { ...sale, items } });
});

router.post('/', authenticate, (req, res) => {
  const {
    branch_id,
    items,
    customer_name,
    customer_phone,
    payment_method = 'Cash',
    discount = 0,
    tax_rate = 0,
    notes = '',
  } = req.body;

  if (!branch_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Branch and at least one sale item are required' });
  }

  const branch = db.prepare('SELECT * FROM branches WHERE id = ? AND is_active = 1').get(Number(branch_id));
  if (!branch) {
    return res.status(404).json({ error: 'Active branch not found' });
  }

  let createdSaleId;
  try {
    createdSaleId = runInTransaction(() => {
      let subtotal = 0;
      let totalCost = 0;
      const preparedItems = [];

      for (const entry of items) {
        const productId = Number(entry.product_id);
        const qty = Number(entry.quantity);
        if (!productId || !Number.isInteger(qty) || qty <= 0) {
          throw new Error('INVALID_ITEM');
        }

        const product = db
          .prepare('SELECT * FROM products WHERE id = ? AND is_active = 1')
          .get(productId);
        if (!product) {
          throw new Error(`PRODUCT_NOT_FOUND:${productId}`);
        }

        const inv = db
          .prepare('SELECT quantity FROM branch_inventory WHERE branch_id = ? AND product_id = ?')
          .get(branch.id, product.id);
        const avail = inv ? inv.quantity : 0;

        if (avail < qty) {
          throw new Error(`INSUFFICIENT_STOCK:${product.name}:${avail}`);
        }

        const unitPrice = entry.unit_price !== undefined ? Number(entry.unit_price) : product.selling_price;
        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error('INVALID_ITEM');
        }
        const unitCost = product.cost_price;
        const lineRevenue = unitPrice * qty;
        const lineCost = unitCost * qty;
        const lineProfit = lineRevenue - lineCost;

        subtotal += lineRevenue;
        totalCost += lineCost;

        preparedItems.push({
          product,
          quantity: qty,
          avail,
          unitPrice,
          unitCost,
          lineRevenue,
          lineCost,
          lineProfit,
        });
      }

      const safeDiscount = Number.isFinite(Number(discount)) ? Number(discount) : 0;
      const safeTaxRate = Number.isFinite(Number(tax_rate)) ? Number(tax_rate) : 0;
      const discountAmount = Math.max(0, Math.min(subtotal, safeDiscount));
      const taxableBase = Math.max(0, subtotal - discountAmount);
      const taxAmount = Math.round(taxableBase * (Math.max(0, safeTaxRate) / 100));
      const totalRevenue = Math.round(taxableBase + taxAmount);
      // Profit is net revenue (ex-tax) minus cost
      const totalProfit = Math.round(taxableBase - totalCost);
      const profitMargin =
        taxableBase > 0 ? Number(((totalProfit / taxableBase) * 100).toFixed(1)) : 0;

      const maxReceipt = db
        .prepare('SELECT COALESCE(MAX(receipt_number), 1000) AS max_num FROM sales')
        .get();
      const nextReceiptNumber = (maxReceipt?.max_num || 1000) + 1;

      const saleInsert = db
        .prepare(
          `INSERT INTO sales
           (receipt_number, branch_id, cashier_id, customer_name, customer_phone, payment_method,
            subtotal, discount, tax, total_revenue, total_cost, total_profit, profit_margin, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          nextReceiptNumber,
          branch.id,
          req.user.id,
          String(customer_name || 'Walk-in Customer').trim(),
          String(customer_phone ?? '').trim(),
          String(payment_method || 'Cash').trim(),
          subtotal,
          discountAmount,
          taxAmount,
          totalRevenue,
          totalCost,
          totalProfit,
          profitMargin,
          String(notes ?? '').trim()
        );

      const saleId = saleInsert.lastInsertRowid;

      const itemStmt = db.prepare(
        `INSERT INTO sale_items
         (sale_id, product_id, product_code, product_name, quantity, unit_price, unit_cost, line_revenue, line_cost, line_profit)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const updateInvStmt = db.prepare(
        'UPDATE branch_inventory SET quantity = ? WHERE branch_id = ? AND product_id = ?'
      );
      const moveStmt = db.prepare(
        `INSERT INTO stock_movements
         (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
         VALUES (?, ?, ?, 'sale', ?, ?, ?, ?, ?)`
      );

      for (const item of preparedItems) {
        itemStmt.run(
          saleId,
          item.product.id,
          item.product.product_code,
          item.product.name,
          item.quantity,
          item.unitPrice,
          item.unitCost,
          item.lineRevenue,
          item.lineCost,
          item.lineProfit
        );

        const newQty = item.avail - item.quantity;
        updateInvStmt.run(newQty, branch.id, item.product.id);
        moveStmt.run(
          branch.id,
          item.product.id,
          req.user.id,
          -item.quantity,
          item.avail,
          newQty,
          `RCP-${nextReceiptNumber}`,
          `Sale Receipt #${nextReceiptNumber}`
        );
      }

      return saleId;
    });
  } catch (err) {
    if (err.message === 'INVALID_ITEM') {
      return res.status(400).json({ error: 'All sale items must have valid product IDs and positive integer quantities' });
    }
    if (err.message?.startsWith('PRODUCT_NOT_FOUND:')) {
      return res.status(404).json({ error: 'One or more products were not found' });
    }
    if (err.message?.startsWith('INSUFFICIENT_STOCK:')) {
      const [, name, avail] = err.message.split(':');
      return res.status(400).json({
        error: `Insufficient stock for ${name} at ${branch.name}. Available: ${avail}`,
      });
    }
    throw err;
  }

  syncAutomatedNotifications();

  const sale = db
    .prepare(
      `SELECT
        s.*,
        b.name AS branch_name,
        b.code AS branch_code,
        b.city AS branch_city,
        b.address AS branch_address,
        b.phone AS branch_phone,
        u.name AS cashier_name
       FROM sales s
       JOIN branches b ON b.id = s.branch_id
       LEFT JOIN users u ON u.id = s.cashier_id
       WHERE s.id = ?`
    )
    .get(createdSaleId);

  db.prepare(
    `INSERT INTO notifications (type, severity, title, message, branch_id)
     VALUES ('new_sale', 'info', 'New Sale Recorded', ?, ?)`
  ).run(
    `Receipt #${sale.receipt_number} recorded at ${sale.branch_name} for ₦${Math.round(
      sale.total_revenue
    ).toLocaleString()} by ${sale.cashier_name || 'Staff'}.`,
    sale.branch_id
  );

  const saleItems = db
    .prepare(
      `SELECT si.*, p.barcode
       FROM sale_items si
       LEFT JOIN products p ON p.id = si.product_id
       WHERE si.sale_id = ?`
    )
    .all(createdSaleId);

  res.status(201).json({
    message: `Sale Completed — Receipt #${sale.receipt_number}`,
    sale: { ...sale, items: saleItems },
  });
});

module.exports = router;
