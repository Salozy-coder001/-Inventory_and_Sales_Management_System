const express = require('express');
const { queryAll, queryOne, execute } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { syncAutomatedNotifications } = require('../services/notificationService');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  const { unreadOnly } = req.query;
  const where = unreadOnly === 'true' ? 'WHERE n.is_read = 0' : '';

  const notifications = await queryAll(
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
  );

  const unreadRow = await queryOne('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0');
  res.json({ notifications, unreadCount: Number(unreadRow?.cnt || 0) });
});

router.post('/sync', authenticate, async (req, res) => {
  await syncAutomatedNotifications();
  const unreadRow = await queryOne('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0');
  res.json({ message: 'Notifications refreshed', unreadCount: Number(unreadRow?.cnt || 0) });
});

router.patch('/read-all', authenticate, async (req, res) => {
  await execute('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
  res.json({ message: 'All notifications marked as read', unreadCount: 0 });
});

router.patch('/:id/read', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  await execute('UPDATE notifications SET is_read = 1 WHERE id = ?', [id]);
  const unreadRow = await queryOne('SELECT COUNT(*) AS cnt FROM notifications WHERE is_read = 0');
  res.json({ message: 'Notification marked as read', unreadCount: Number(unreadRow?.cnt || 0) });
});

module.exports = router;
