const express = require('express');
const { queryAll, queryOne, execute, runInTransaction } = require('../config/db');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { syncAutomatedNotifications } = require('../services/notificationService');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  const branches = await queryAll(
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
  );

  res.json({ branches });
});

router.post('/', authenticate, requireAdmin, async (req, res) => {
  const { code, name, city, address, phone, manager_name } = req.body;
  if (!name || !city) {
    return res.status(400).json({ error: 'Branch name and city are required' });
  }

  const branchCode =
    (code && code.trim().toUpperCase()) ||
    `STR-${city.trim().slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-3)}`;

  const existing = await queryOne('SELECT id FROM branches WHERE code = ?', [branchCode]);
  if (existing) {
    return res.status(409).json({ error: 'Branch code already exists' });
  }

  const branchId = await runInTransaction(async (tx) => {
    const info = await tx.execute(
      `INSERT INTO branches (code, name, city, address, phone, manager_name)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        branchCode,
        name.trim(),
        city.trim(),
        (address || '').trim(),
        (phone || '').trim(),
        (manager_name || '').trim(),
      ]
    );

    const newId = info.lastInsertRowid;
    const products = await tx.queryAll('SELECT id FROM products');
    for (const p of products) {
      await tx.execute(
        'INSERT OR IGNORE INTO branch_inventory (branch_id, product_id, quantity) VALUES (?, ?, 0)',
        [newId, p.id]
      );
    }
    return newId;
  });

  const created = await queryOne('SELECT * FROM branches WHERE id = ?', [branchId]);
  res.status(201).json({ branch: created });
});

router.put('/:id', authenticate, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT * FROM branches WHERE id = ?', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Branch not found' });
  }

  const { name, city, address, phone, manager_name, is_active } = req.body;
  await execute(
    `UPDATE branches
     SET name = ?, city = ?, address = ?, phone = ?, manager_name = ?, is_active = ?
     WHERE id = ?`,
    [
      name?.trim() || existing.name,
      city?.trim() || existing.city,
      address !== undefined ? address.trim() : existing.address,
      phone !== undefined ? phone.trim() : existing.phone,
      manager_name !== undefined ? manager_name.trim() : existing.manager_name,
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      id,
    ]
  );

  const updated = await queryOne('SELECT * FROM branches WHERE id = ?', [id]);
  res.json({ branch: updated });
});

router.post('/transfer', authenticate, async (req, res) => {
  const { from_branch_id, to_branch_id, product_id, quantity, note } = req.body;
  const qty = Number(quantity);

  if (!from_branch_id || !to_branch_id || !product_id || !Number.isInteger(qty) || qty <= 0) {
    return res.status(400).json({ error: 'Valid source branch, destination branch, product, and positive quantity are required' });
  }
  if (Number(from_branch_id) === Number(to_branch_id)) {
    return res.status(400).json({ error: 'Source and destination branches must be different' });
  }

  const product = await queryOne('SELECT id, name, product_code FROM products WHERE id = ?', [
    Number(product_id),
  ]);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }

  const fromBranch = await queryOne('SELECT id, name FROM branches WHERE id = ? AND is_active = 1', [
    Number(from_branch_id),
  ]);
  const toBranch = await queryOne('SELECT id, name FROM branches WHERE id = ? AND is_active = 1', [
    Number(to_branch_id),
  ]);
  if (!fromBranch || !toBranch) {
    return res.status(404).json({ error: 'Branch not found' });
  }

  try {
    await runInTransaction(async (tx) => {
      const sourceInv = await tx.queryOne(
        'SELECT quantity FROM branch_inventory WHERE branch_id = ? AND product_id = ?',
        [fromBranch.id, product.id]
      );
      const currentFrom = sourceInv ? sourceInv.quantity : 0;

      if (currentFrom < qty) {
        throw new Error(`INSUFFICIENT_STOCK:${currentFrom}`);
      }

      await tx.execute(
        `INSERT INTO branch_inventory (branch_id, product_id, quantity)
         VALUES (?, ?, 0)
         ON CONFLICT(branch_id, product_id) DO NOTHING`,
        [toBranch.id, product.id]
      );

      const destInv = await tx.queryOne(
        'SELECT quantity FROM branch_inventory WHERE branch_id = ? AND product_id = ?',
        [toBranch.id, product.id]
      );
      const currentTo = destInv ? destInv.quantity : 0;

      const nextFrom = currentFrom - qty;
      const nextTo = currentTo + qty;

      await tx.execute(
        'UPDATE branch_inventory SET quantity = ? WHERE branch_id = ? AND product_id = ?',
        [nextFrom, fromBranch.id, product.id]
      );
      await tx.execute(
        "UPDATE branch_inventory SET quantity = ?, last_restocked_at = datetime('now') WHERE branch_id = ? AND product_id = ?",
        [nextTo, toBranch.id, product.id]
      );

      const ref = `TRF-${Date.now().toString().slice(-6)}`;
      await tx.execute(
        `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
         VALUES (?, ?, ?, 'transfer_out', ?, ?, ?, ?, ?)`,
        [
          fromBranch.id,
          product.id,
          req.user.id,
          -qty,
          currentFrom,
          nextFrom,
          ref,
          String(note ?? '').trim() || `Transferred to ${toBranch.name}`,
        ]
      );

      await tx.execute(
        `INSERT INTO stock_movements (branch_id, product_id, user_id, type, quantity_change, previous_qty, new_qty, reference, note)
         VALUES (?, ?, ?, 'transfer_in', ?, ?, ?, ?, ?)`,
        [
          toBranch.id,
          product.id,
          req.user.id,
          qty,
          currentTo,
          nextTo,
          ref,
          String(note ?? '').trim() || `Received from ${fromBranch.name}`,
        ]
      );
    });

    await syncAutomatedNotifications();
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
