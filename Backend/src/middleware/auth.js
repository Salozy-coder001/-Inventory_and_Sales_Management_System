const jwt = require('jsonwebtoken');
const { queryOne, execute } = require('../config/db');

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
        throw new Error('JWT_SECRET environment variable must be set in production');
      })()
    : 'stockiq_capstone_dev_secret_key');

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = header.slice(7);
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const selectUserSql = `SELECT u.id, u.name, u.email, u.role, u.branch_id, u.avatar_color, u.is_active,
                b.name AS branch_name
         FROM users u
         LEFT JOIN branches b ON b.id = u.branch_id
         WHERE `;

    let user = await queryOne(`${selectUserSql} u.id = ?`, [decoded.id]);
    if (!user && decoded.email) {
      user = await queryOne(`${selectUserSql} lower(u.email) = lower(?)`, [
        String(decoded.email).trim(),
      ]);
    }

    // Re-hydrate validly signed JWT session on fresh serverless container
    if (!user && decoded.email) {
      const cleanEmail = String(decoded.email).trim().toLowerCase();
      const validBranch =
        decoded.branch_id &&
        (await queryOne('SELECT id FROM branches WHERE id = ?', [decoded.branch_id]))?.id;
      const fallbackBranch =
        validBranch ||
        (await queryOne('SELECT id FROM branches ORDER BY id ASC LIMIT 1'))?.id ||
        null;
      const role = decoded.role === 'admin' ? 'admin' : 'staff';
      await execute(
        `INSERT OR IGNORE INTO users (name, email, password_hash, role, branch_id, avatar_color, is_active)
         VALUES (?, ?, ?, ?, ?, '#6366f1', 1)`,
        [
          decoded.name || 'StockIQ User',
          cleanEmail,
          '$2a$10$rehydratedsessionplaceholder00000000000000000000000000',
          role,
          fallbackBranch,
        ]
      );
      user = await queryOne(`${selectUserSql} lower(u.email) = lower(?)`, [cleanEmail]);
    }

    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Invalid or deactivated account' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required for this action' });
  }
  next();
}

module.exports = { authenticate, requireAdmin, JWT_SECRET };
