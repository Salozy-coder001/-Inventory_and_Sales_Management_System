const express = require('express');
const { db } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { syncAutomatedNotifications } = require('../services/notificationService');

const router = express.Router();

router.get('/', authenticate, (req, res) => {
  const { unreadOnly } = req.query;
  const where = unreadOnly === 'true' ? 'WHERE n.is_read = 0' : '';

  const notifications = db
    .prepare(
      `SELECT
        n.*,
        b.name AS branch_name,
        p.name AS product_name,
        p.product_code
       FROM notifications n
       LEFT JOIN branches b ON b.id = n.branch_id
       LEFT JOIN products p ON p.id = n.product_id
       ${where}
       ORDER BY n.is_read ASC, n.created_at DESC, n.id DESC
       LIMIT 60`
    )
    .all();

  const unreadCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0')
    .get()?.cnt || 0;

  res.json({ notifications, unreadCount });
});

router.post('/sync', authenticate, (req, res) => {
  syncAutomatedNotifications();
  const unreadCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0')
    .get()?.cnt || 0;
  res.json({ message: 'Notifications refreshed', unreadCount });
});

router.patch('/read-all', authenticate, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE is_read = 0').run();
  res.json({ message: 'All notifications marked as read', unreadCount: 0 });
});

router.patch('/:id/read', authenticate, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
  const unreadCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0')
    .get()?.cnt || 0;
  res.json({ message: 'Notification marked as read', unreadCount });
});

module.exports = router;
