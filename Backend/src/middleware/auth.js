const jwt = require('jsonwebtoken');
const { db } = require('../config/db');

const JWT_SECRET =
  process.env.JWT_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
        throw new Error('JWT_SECRET environment variable must be set in production');
      })()
    : 'stockiq_capstone_dev_secret_key');

function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = header.slice(7);
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.branch_id, u.avatar_color, u.is_active,
                b.name AS branch_name
         FROM users u
         LEFT JOIN branches b ON b.id = u.branch_id
         WHERE u.id = ?`
      )
      .get(decoded.id);

    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Invalid or deactivated account' });
    }

    req.user = user;
    next();
  } catch (err) {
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
