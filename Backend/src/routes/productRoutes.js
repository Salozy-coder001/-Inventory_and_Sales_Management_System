const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { db, runInTransaction } = require('../config/db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { getPredictiveStockAlerts } = require('../services/analyticsService');
const { syncAutomatedNotifications } = require('../services/notificationService');

const router = express.Router();

const uploadDir = process.env.VERCEL
  ? '/tmp/uploads/products'
  : path.resolve(__dirname, '../../uploads/products');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    cb(null, `prod-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      const err = new Error('Only image files are allowed');
      err.status = 400;
      cb(err);
    }
  },
});

function generateProductCode(name) {
  const prefix = (name || 'PRD')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'X');
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM products').get();
  let num = (countRow?.cnt || 0) + 1;
  let candidate = `${prefix}${String(num).padStart(3, '0')}`;
  while (db.prepare('SELECT id FROM products WHERE product_code = ?').get(candidate)) {
    num += 1;
    candidate = `${prefix}${String(num).padStart(3, '0')}`;
  }
  return candidate;
}

function generateBarcode(productCode) {
  const clean = (productCode || 'PRD001').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let candidate = `SIQ-${clean}`;
  let suffix = 1;
  while (db.prepare('SELECT id FROM products WHERE barcode = ?').get(candidate)) {
    candidate = `SIQ-${clean}-${suffix++}`;
  }
  return candidate;
}

router.get('/', authenticate, (req, res) => {
  const { branchId, categoryId, search, includeInactive } = req.query;

  const conditions = [];
  const params = [];

  if (includeInactive !== 'true') {
    conditions.push('p.is_active = 1');
  }
  if (categoryId) {
    conditions.push('p.category_id = ?');
    params.push(Number(categoryId));
  }
  if (search && search.trim()) {
    const term = `%${search.trim()}%`;
    conditions.push('(p.name LIKE ? OR p.product_code LIKE ? OR p.barcode LIKE ? OR p.supplier LIKE ?)');
    params.push(term, term, term, term);
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  const products = db
    .prepare(
      `SELECT
        p.*,
        c.name AS category_name,
        c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       ${where}
       ORDER BY p.id DESC`
    )
    .all(...params);

  const inventoryRows = db
    .prepare(
      `SELECT bi.product_id, bi.branch_id, bi.quantity, b.name AS branch_name, b.code AS branch_code
       FROM branch_inventory bi
       JOIN branches b ON b.id = bi.branch_id
       WHERE b.is_active = 1`
    )
    .all();

  const sales30dRows = db
    .prepare(
      `SELECT
        si.product_id,
        s.branch_id,
        SUM(si.quantity) AS sold_30d
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE s.created_at >= datetime('now', '-30 days')
       GROUP BY si.product_id, s.branch_id`
    )
    .all();

  const alerts = getPredictiveStockAlerts(branchId || null);
  const alertMap = new Map();
  for (const a of alerts) {
    const existing = alertMap.get(a.product_id);
    if (!existing || (a.days_until_stockout ?? 9999) < (existing.days_until_stockout ?? 9999)) {
      alertMap.set(a.product_id, a);
    }
  }

  const enriched = products.map((p) => {
    const branchStocks = inventoryRows
      .filter((r) => r.product_id === p.id)
      .map((r) => ({
        branch_id: r.branch_id,
        branch_name: r.branch_name,
        branch_code: r.branch_code,
        quantity: r.quantity,
      }));

    const selectedBranchStock = branchId
      ? branchStocks.find((b) => b.branch_id === Number(branchId))?.quantity || 0
      : branchStocks.reduce((acc, b) => acc + b.quantity, 0);

    const totalSold30d = sales30dRows
      .filter((s) => s.product_id === p.id && (!branchId || s.branch_id === Number(branchId)))
      .reduce((acc, s) => acc + s.sold_30d, 0);

    const avgDailySales = totalSold30d / 30;
    const daysUntilStockout =
      selectedBranchStock === 0
        ? 0
        : avgDailySales > 0
          ? Math.max(1, Math.round(selectedBranchStock / avgDailySales))
          : null;

    const unitProfit = p.selling_price - p.cost_price;
    const marginPct = p.selling_price > 0 ? Number(((unitProfit / p.selling_price) * 100).toFixed(1)) : 0;

    return {
      ...p,
      unit_profit: Math.round(unitProfit),
      margin_pct: marginPct,
      total_stock: branchStocks.reduce((acc, b) => acc + b.quantity, 0),
      branch_stock: selectedBranchStock,
      branch_stocks: branchStocks,
      sold_last_30d: totalSold30d,
      avg_daily_sales: Number(avgDailySales.toFixed(2)),
      days_until_stockout: daysUntilStockout,
      alert: alertMap.get(p.id) || null,
    };
  });

  res.json({ products: enriched });
});

router.get('/movements', authenticate, (req, res) => {
  const { branchId, limit = 40 } = req.query;
  const safeLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 40));
  const branchCond = branchId ? 'WHERE sm.branch_id = ?' : '';
  const params = branchId ? [Number(branchId), safeLimit] : [safeLimit];

  const movements = db
    .prepare(
      `SELECT
        sm.*,
        b.name AS branch_name,
        p.name AS product_name,
        p.product_code,
        u.name AS user_name
       FROM stock_movements sm
       JOIN branches b ON b.id = sm.branch_id
       JOIN products p ON p.id = sm.product_id
       LEFT JOIN users u ON u.id = sm.user_id
       ${branchCond}
       ORDER BY sm.created_at DESC, sm.id DESC
       LIMIT ?`
    )
    .all(...params);

  res.json({ movements });
});

router.get('/lookup/:code', authenticate, (req, res) => {
  const code = req.params.code.trim();
  const branchId = req.query.branchId ? Number(req.query.branchId) : null;

  const product = db
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.is_active = 1 AND (lower(p.barcode) = lower(?) OR lower(p.product_code) = lower(?))
       LIMIT 1`
    )
    .get(code, code);

  if (!product) {
    return res.status(404).json({ error: `No product found matching barcode or ID "${code}"` });
  }

  const branchStocks = db
    .prepare(
      `SELECT bi.branch_id, b.name AS branch_name, b.city, bi.quantity
       FROM branch_inventory bi
       JOIN branches b ON b.id = bi.branch_id
       WHERE bi.product_id = ? AND b.is_active = 1
       ORDER BY b.id ASC`
    )
    .all(product.id);

  let availableStock = 0;
  if (branchId) {
    availableStock = branchStocks.find((b) => b.branch_id === branchId)?.quantity || 0;
  } else {
    availableStock = branchStocks.reduce((acc, b) => acc + b.quantity, 0);
  }

  res.json({
    product: {
      ...product,
      available_stock: availableStock,
      total_stock: branchStocks.reduce((acc, b) => acc + b.quantity, 0),
      branch_stocks: branchStocks,
    },
  });
});

router.post('/:id/image', authenticate, requireAdmin, upload.single('image'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, image_url FROM products WHERE id = ?').get(id);
  if (!existing) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    return res.status(404).json({ error: 'Product not found' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'Image file is required' });
  }
  let imageUrl = `/uploads/products/${req.file.filename}`;
  try {
    const buf = fs.readFileSync(req.file.path);
    if (buf.length <= 400 * 1024) {
      const mime = req.file.mimetype || 'image/jpeg';
      imageUrl = `data:${mime};base64,${buf.toString('base64')}`;
      fs.unlinkSync(req.file.path);
    }
  } catch {
    // Keep /uploads path if inline encoding fails
  }
  db.prepare("UPDATE products SET image_url = ?, updated_at = datetime('now') WHERE id = ?").run(
    imageUrl,
    id
  );
  if (existing.image_url && existing.image_url.startsWith('/uploads/products/')) {
    const oldPath = path.resolve(uploadDir, path.basename(existing.image_url));
    if (oldPath.startsWith(uploadDir + path.sep) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json({ image_url: imageUrl, product: updated });
});

router.post('/', authenticate, requireAdmin, (req, res) => {
  const {
    product_code,
    barcode,
    name,
    category_id,
    cost_price,
    selling_price,
    reorder_level,
    unit,
    supplier,
    description,
    initial_stock,
  } = req.body;

  if (!name || cost_price === undefined || selling_price === undefined) {
    return res.status(400).json({ error: 'Product name, cost price, and selling price are required' });
  }

  const cost = Number(cost_price);
  const price = Number(selling_price);
  if (Number.isNaN(cost) || cost < 0 || Number.isNaN(price) || price < 0) {
    return res.status(400).json({ error: 'Cost and selling prices must be non-negative numbers' });
  }

  const finalCode = (product_code && product_code.trim().toUpperCase()) || generateProductCode(name);
  const finalBarcode = (barcode && barcode.trim().toUpperCase()) || generateBarcode(finalCode);

  const dup = db
    .prepare('SELECT id FROM products WHERE lower(product_code) = lower(?) OR lower(barcode) = lower(?)')
    .get(finalCode, finalBarcode);
  if (dup) {
    return res.status(409).json({ error: 'Product ID or Barcode already exists' });
  }

  const productId = runInTransaction(() => {
    const info = db
      .prepare(
        `INSERT INTO products
         (product_code, barcode, name, category_id, cost_price, selling_price, reorder_level, unit, supplier, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        finalCode,
        finalBarcode,
        name.trim(),
        category_id ? Number(category_id) : null,
        cost,
        price,
        reorder_level !== undefined ? Number(reorder_level) : 8,
        (unit || 'pcs').trim(),
        (supplier || '').trim(),
        (description || '').trim()
      );

    const pid = info.lastInsertRowid;
    const branches = db.prepare('SELECT id FROM branches WHERE is_active = 1').all();
    const stockMap = initial_stock && typeof initial_stock === 'object' ? initial_stock : {};

    const invStmt = db.prepare(
      'INSERT INTO branch_inventory (branch_id, product_id, quantity) VALUES (?, ?, ?)'
    );
    const movStmt = db.prepare(
      `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
       VALUES (?, ?, ?, 'restock', ?, 0, ?, ?, 'Initial stock on product creation')`
    );

    for (const b of branches) {
      const qty = Math.max(0, Number(stockMap[b.id] ?? stockMap[String(b.id)] ?? 0) || 0);
      invStmt.run(b.id, pid, qty);
      if (qty > 0) {
        movStmt.run(b.id, pid, req.user.id, qty, qty, `INIT-${finalCode}`);
      }
    }

    return pid;
  });

  syncAutomatedNotifications();
  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  res.status(201).json({ product: created });
});

router.put('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found' });
  }

  const {
    name,
    category_id,
    cost_price,
    selling_price,
    reorder_level,
    unit,
    supplier,
    description,
    barcode,
    is_active,
  } = req.body;

  const nextCost = cost_price !== undefined ? Number(cost_price) : existing.cost_price;
  const nextPrice = selling_price !== undefined ? Number(selling_price) : existing.selling_price;
  const nextReorder = reorder_level !== undefined ? Number(reorder_level) : existing.reorder_level;
  if (
    !Number.isFinite(nextCost) ||
    nextCost < 0 ||
    !Number.isFinite(nextPrice) ||
    nextPrice < 0 ||
    !Number.isFinite(nextReorder) ||
    nextReorder < 0
  ) {
    return res.status(400).json({ error: 'Prices and reorder level must be non-negative numbers' });
  }

  const nextBarcode =
    typeof barcode === 'string' && barcode.trim()
      ? barcode.trim().toUpperCase()
      : existing.barcode;
  if (nextBarcode !== existing.barcode) {
    const dupBarcode = db
      .prepare('SELECT id FROM products WHERE lower(barcode) = lower(?) AND id != ?')
      .get(nextBarcode, id);
    if (dupBarcode) {
      return res.status(409).json({ error: 'Barcode already belongs to another product' });
    }
  }

  db.prepare(
    `UPDATE products
     SET name = ?, category_id = ?, cost_price = ?, selling_price = ?, reorder_level = ?,
         unit = ?, supplier = ?, description = ?, barcode = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    (typeof name === 'string' && name.trim()) || existing.name,
    category_id !== undefined ? (category_id ? Number(category_id) : null) : existing.category_id,
    nextCost,
    nextPrice,
    Math.round(nextReorder),
    (typeof unit === 'string' && unit.trim()) || existing.unit,
    supplier !== undefined ? String(supplier ?? '').trim() : existing.supplier,
    description !== undefined ? String(description ?? '').trim() : existing.description,
    nextBarcode,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    id
  );

  syncAutomatedNotifications();
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json({ product: updated });
});

router.delete('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found' });
  }

  const hasSales = db.prepare('SELECT 1 FROM sale_items WHERE product_id = ? LIMIT 1').get(id);
  if (hasSales) {
    db.prepare("UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    return res.json({ message: 'Product archived (has historical sales records)' });
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  res.json({ message: 'Product deleted permanently' });
});

router.post('/:id/adjust-stock', authenticate, (req, res) => {
  const productId = Number(req.params.id);
  const { branch_id, quantity_change, mode = 'add', note } = req.body;
  const qtyVal = Number(quantity_change);

  if (!branch_id || !Number.isFinite(qtyVal)) {
    return res.status(400).json({ error: 'Branch ID and valid quantity are required' });
  }

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }

  const branch = db.prepare('SELECT * FROM branches WHERE id = ?').get(Number(branch_id));
  if (!branch) {
    return res.status(404).json({ error: 'Branch not found' });
  }

  let resultPayload;
  try {
    resultPayload = runInTransaction(() => {
      db.prepare(
        `INSERT INTO branch_inventory (branch_id, product_id, quantity)
         VALUES (?, ?, 0)
         ON CONFLICT(branch_id, product_id) DO NOTHING`
      ).run(branch.id, productId);

      const inv = db
        .prepare('SELECT quantity FROM branch_inventory WHERE branch_id = ? AND product_id = ?')
        .get(branch.id, productId);
      const prevQty = inv ? inv.quantity : 0;

      const newQty = mode === 'set' ? Math.max(0, Math.round(qtyVal)) : prevQty + Math.round(qtyVal);
      if (newQty < 0) {
        throw new Error(`NEGATIVE_STOCK:${prevQty}`);
      }

      const delta = newQty - prevQty;
      const moveType = delta >= 0 ? 'restock' : 'adjustment';

      db.prepare(
        "UPDATE branch_inventory SET quantity = ?, last_restocked_at = CASE WHEN ? > 0 THEN datetime('now') ELSE last_restocked_at END WHERE branch_id = ? AND product_id = ?"
      ).run(newQty, delta, branch.id, productId);

      db.prepare(
        `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        branch.id,
        productId,
        req.user.id,
        moveType,
        delta,
        prevQty,
        newQty,
        `ADJ-${Date.now().toString().slice(-6)}`,
        String(note ?? '').trim() || (delta >= 0 ? 'Stock replenishment' : 'Manual stock adjustment')
      );

      // Clear resolved out-of-stock or low-stock notifications if restocked above threshold
      if (newQty > product.reorder_level) {
        db.prepare(
          `UPDATE notifications SET is_read = 1
           WHERE branch_id = ? AND product_id = ? AND type IN ('low_stock', 'out_of_stock')`
        ).run(branch.id, productId);
      }

      return { previous_qty: prevQty, new_qty: newQty, quantity_change: delta };
    });
  } catch (err) {
    if (err.message && err.message.startsWith('NEGATIVE_STOCK:')) {
      return res.status(400).json({ error: 'Resulting stock cannot be negative' });
    }
    throw err;
  }

  syncAutomatedNotifications();
  res.json({
    message: `Updated ${product.name} at ${branch.name} to ${resultPayload.new_qty} units`,
    ...resultPayload,
  });
});

module.exports = router;
