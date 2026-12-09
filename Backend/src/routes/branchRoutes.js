const express = require('express');
const { db, runInTransaction } = require('../config/db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { syncAutomatedNotifications } = require('../services/notificationService');

const router = express.Router();

router.get('/', authenticate, (req, res) => {
  const branches = db
    .prepare(
      `SELECT
        b.*,
        COALESCE(SUM(bi.quantity), 0) AS total_units,
        ROUND(COALESCE(SUM(bi.quantity * p.cost_price), 0)) AS cost_value,
        ROUND(COALESCE(SUM(bi.quantity * p.selling_price), 0)) AS retail_value,
        (
          SELECT COUNT(*)
          FROM branch_inventory bi2
          JOIN products p2 ON p2.id = bi2.product_id
          WHERE bi2.branch_id = b.id AND p2.is_active = 1 AND bi2.quantity <= p2.reorder_level
        ) AS low_stock_count,
        (
          SELECT COALESCE(ROUND(SUM(s.total_revenue)), 0)
          FROM sales s
          WHERE s.branch_id = b.id AND s.created_at >= datetime('now', '-30 days')
        ) AS revenue_30d,
        (
          SELECT COALESCE(ROUND(SUM(s.total_profit)), 0)
          FROM sales s
          WHERE s.branch_id = b.id AND s.created_at >= datetime('now', '-30 days')
        ) AS profit_30d
       FROM branches b
       LEFT JOIN branch_inventory bi ON bi.branch_id = b.id
       LEFT JOIN products p ON p.id = bi.product_id AND p.is_active = 1
       GROUP BY b.id
       ORDER BY b.id ASC`
    )
    .all();

  res.json({ branches });
});

router.post('/', authenticate, requireAdmin, (req, res) => {
  const { code, name, city, address, phone, manager_name } = req.body;
  if (!name || !city) {
    return res.status(400).json({ error: 'Branch name and city are required' });
  }

  const branchCode =
    (code && code.trim().toUpperCase()) ||
    `STR-${city.trim().slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-3)}`;

  const existing = db.prepare('SELECT id FROM branches WHERE code = ?').get(branchCode);
  if (existing) {
    return res.status(409).json({ error: 'Branch code already exists' });
  }

  const branchId = runInTransaction(() => {
    const info = db
      .prepare(
        `INSERT INTO branches (code, name, city, address, phone, manager_name)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        branchCode,
        name.trim(),
        city.trim(),
        (address || '').trim(),
        (phone || '').trim(),
        (manager_name || '').trim()
      );

    const newId = info.lastInsertRowid;
    const products = db.prepare('SELECT id FROM products').all();
    const invStmt = db.prepare(
      'INSERT OR IGNORE INTO branch_inventory (branch_id, product_id, quantity) VALUES (?, ?, 0)'
    );
    for (const p of products) {
      invStmt.run(newId, p.id);
    }
    return newId;
  });

  const created = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId);
  res.status(201).json({ branch: created });
});

router.put('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Branch not found' });
  }

  const { name, city, address, phone, manager_name, is_active } = req.body;
  db.prepare(
    `UPDATE branches
     SET name = ?, city = ?, address = ?, phone = ?, manager_name = ?, is_active = ?
     WHERE id = ?`
  ).run(
    name?.trim() || existing.name,
    city?.trim() || existing.city,
    address !== undefined ? address.trim() : existing.address,
    phone !== undefined ? phone.trim() : existing.phone,
    manager_name !== undefined ? manager_name.trim() : existing.manager_name,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    id
  );

  const updated = db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
  res.json({ branch: updated });
});

router.post('/transfer', authenticate, (req, res) => {
  const { from_branch_id, to_branch_id, product_id, quantity, note } = req.body;
  const qty = Number(quantity);

  if (!from_branch_id || !to_branch_id || !product_id || !Number.isInteger(qty) || qty <= 0) {
    return res.status(400).json({ error: 'Valid source branch, destination branch, product, and positive quantity are required' });
  }
  if (Number(from_branch_id) === Number(to_branch_id)) {
    return res.status(400).json({ error: 'Source and destination branches must be different' });
  }

  const product = db.prepare('SELECT id, name, product_code FROM products WHERE id = ?').get(Number(product_id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }

  const fromBranch = db.prepare('SELECT id, name FROM branches WHERE id = ? AND is_active = 1').get(Number(from_branch_id));
  const toBranch = db.prepare('SELECT id, name FROM branches WHERE id = ? AND is_active = 1').get(Number(to_branch_id));
  if (!fromBranch || !toBranch) {
    return res.status(404).json({ error: 'Branch not found' });
  }

  try {
    runInTransaction(() => {
      const sourceInv = db
        .prepare('SELECT quantity FROM branch_inventory WHERE branch_id = ? AND product_id = ?')
        .get(fromBranch.id, product.id);
      const currentFrom = sourceInv ? sourceInv.quantity : 0;

      if (currentFrom < qty) {
        throw new Error(`INSUFFICIENT_STOCK:${currentFrom}`);
      }

      db.prepare(
        `INSERT INTO branch_inventory (branch_id, product_id, quantity)
         VALUES (?, ?, 0)
         ON CONFLICT(branch_id, product_id) DO NOTHING`
      ).run(toBranch.id, product.id);

      const destInv = db
        .prepare('SELECT quantity FROM branch_inventory WHERE branch_id = ? AND product_id = ?')
        .get(toBranch.id, product.id);
      const currentTo = destInv ? destInv.quantity : 0;

      const nextFrom = currentFrom - qty;
      const nextTo = currentTo + qty;

      db.prepare('UPDATE branch_inventory SET quantity = ? WHERE branch_id = ? AND product_id = ?').run(
        nextFrom,
        fromBranch.id,
        product.id
      );
      db.prepare(
        "UPDATE branch_inventory SET quantity = ?, last_restocked_at = datetime('now') WHERE branch_id = ? AND product_id = ?"
      ).run(nextTo, toBranch.id, product.id);

      const ref = `TRF-${Date.now().toString().slice(-6)}`;
      db.prepare(
        `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
         VALUES (?, ?, ?, 'transfer_out', ?, ?, ?, ?, ?)`
      ).run(
        fromBranch.id,
        product.id,
        req.user.id,
        -qty,
        currentFrom,
        nextFrom,
        ref,
        String(note ?? '').trim() || `Transferred to ${toBranch.name}`
      );

      db.prepare(
        `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
         VALUES (?, ?, ?, 'transfer_in', ?, ?, ?, ?, ?)`
      ).run(
        toBranch.id,
        product.id,
        req.user.id,
        qty,
        currentTo,
        nextTo,
        ref,
        String(note ?? '').trim() || `Received from ${fromBranch.name}`
      );
    });

    syncAutomatedNotifications();
    res.json({
      message: `Transferred ${qty} units of ${product.name} from ${fromBranch.name} to ${toBranch.name}`,
    });
  } catch (err) {
    if (err.message && err.message.startsWith('INSUFFICIENT_STOCK:')) {
      const avail = err.message.split(':')[1];
      return res.status(400).json({
        error: `Insufficient stock at ${fromBranch.name}. Available: ${avail}`,
      });
    }
    throw err;
  }
});

module.exports = router;
