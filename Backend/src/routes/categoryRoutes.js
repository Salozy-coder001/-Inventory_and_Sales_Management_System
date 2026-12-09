const express = require('express');
const { db } = require('../config/db');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticate, (req, res) => {
  const categories = db
    .prepare(
      `SELECT
        c.*,
        COUNT(DISTINCT CASE WHEN p.is_active = 1 THEN p.id END) AS product_count,
        COALESCE(SUM(CASE WHEN p.is_active = 1 THEN bi.quantity ELSE 0 END), 0) AS total_units,
        ROUND(COALESCE(SUM(CASE WHEN p.is_active = 1 THEN bi.quantity * p.selling_price ELSE 0 END), 0)) AS retail_value
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN branch_inventory bi ON bi.product_id = p.id
       GROUP BY c.id
       ORDER BY c.name ASC`
    )
    .all();

  res.json({ categories });
});

router.post('/', authenticate, requireAdmin, (req, res) => {
  const { name, description, color } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Category name is required' });
  }

  const existing = db
    .prepare('SELECT id FROM categories WHERE lower(name) = lower(?)')
    .get(name.trim());
  if (existing) {
    return res.status(409).json({ error: 'Category already exists' });
  }

  const result = db
    .prepare('INSERT INTO categories (name, description, color) VALUES (?, ?, ?)')
    .run(name.trim(), (description || '').trim(), color || '#6366f1');

  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ category });
});

router.put('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Category not found' });
  }

  const { name, description, color } = req.body;
  db.prepare('UPDATE categories SET name = ?, description = ?, color = ? WHERE id = ?').run(
    name?.trim() || existing.name,
    description !== undefined ? description.trim() : existing.description,
    color || existing.color,
    id
  );

  const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  res.json({ category: updated });
});

router.delete('/:id', authenticate, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Category not found' });
  }
  db.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').run(id);
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ message: 'Category deleted' });
});

module.exports = router;
