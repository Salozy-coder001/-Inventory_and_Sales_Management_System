const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../config/db');
const { authenticate, requireAdmin, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      branch_id: user.branch_id ?? null,
    },
    JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
}

function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    branch_id: u.branch_id,
    branch_name: u.branch_name || null,
    avatar_color: u.avatar_color,
    is_active: Boolean(u.is_active),
    created_at: u.created_at,
  };
}

function verifyCredentials(email, password) {
  if (!email || !password) {
    return { status: 400, error: 'Email and password are required' };
  }

  const user = db
    .prepare(
      `SELECT u.*, b.name AS branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE lower(u.email) = lower(?)`
    )
    .get(String(email).trim());

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return { status: 401, error: 'Invalid email or password' };
  }

  if (!user.is_active) {
    return { status: 403, error: 'Account is deactivated. Contact your administrator.' };
  }

  return { user };
}

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const result = verifyCredentials(email, password);
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }

  if (result.user.role === 'admin') {
    return res.status(403).json({
      error: 'Administrator sign-in is not permitted on the public login page.',
    });
  }

  const token = signToken(result.user);
  res.json({ token, user: sanitizeUser(result.user) });
});

router.post('/admin-login', (req, res) => {
  const { email, password } = req.body;
  const result = verifyCredentials(email, password);
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }

  if (result.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }

  const token = signToken(result.user);
  res.json({ token, user: sanitizeUser(result.user) });
});

router.post('/register', (req, res) => {
  const { name, email, password, branch_id } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
    .get(email.trim());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const defaultBranch =
    branch_id ||
    db.prepare('SELECT id FROM branches WHERE is_active = 1 ORDER BY id ASC LIMIT 1').get()?.id ||
    null;

  const hash = bcrypt.hashSync(password, 10);
  const colors = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'];
  const color = colors[Math.floor(Math.random() * colors.length)];

  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, branch_id, avatar_color)
       VALUES (?, ?, ?, 'staff', ?, ?)`
    )
    .run(name.trim(), email.trim().toLowerCase(), hash, defaultBranch, color);

  const user = db
    .prepare(
      `SELECT u.*, b.name AS branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE u.id = ?`
    )
    .get(result.lastInsertRowid);

  const token = signToken(user);
  res.status(201).json({ token, user: sanitizeUser(user) });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.get('/users', authenticate, requireAdmin, (req, res) => {
  const users = db
    .prepare(
      `SELECT u.*, b.name AS branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       ORDER BY u.created_at DESC`
    )
    .all();
  res.json({ users: users.map(sanitizeUser) });
});

router.post('/users', authenticate, requireAdmin, (req, res) => {
  const { name, email, password, role, branch_id } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
    .get(email.trim());
  if (existing) {
    return res.status(409).json({ error: 'Email already exists' });
  }
  const hash = bcrypt.hashSync(password, 10);
  const validRole = role === 'admin' ? 'admin' : 'staff';
  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, branch_id, avatar_color)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(name.trim(), email.trim().toLowerCase(), hash, validRole, branch_id || null, '#6366f1');

  const created = db
    .prepare(
      `SELECT u.*, b.name AS branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE u.id = ?`
    )
    .get(result.lastInsertRowid);
  res.status(201).json({ user: sanitizeUser(created) });
});

router.patch('/users/:id', authenticate, requireAdmin, (req, res) => {
  const userId = Number(req.params.id);
  const { role, branch_id, is_active } = req.body;
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) {
    return res.status(404).json({ error: 'User not found' });
  }

  const nextRole = role === 'admin' || role === 'staff' ? role : target.role;
  const nextBranch = branch_id !== undefined ? branch_id : target.branch_id;
  const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : target.is_active;

  db.prepare('UPDATE users SET role = ?, branch_id = ?, is_active = ? WHERE id = ?').run(
    nextRole,
    nextBranch,
    nextActive,
    userId
  );

  const updated = db
    .prepare(
      `SELECT u.*, b.name AS branch_name
       FROM users u
       LEFT JOIN branches b ON b.id = u.branch_id
       WHERE u.id = ?`
    )
    .get(userId);
  res.json({ user: sanitizeUser(updated) });
});

module.exports = router;
