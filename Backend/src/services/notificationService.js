const { queryAll, execute } = require('../config/db');
const { getPredictiveStockAlerts, getSmartInsights } = require('./analyticsService');

async function syncAutomatedNotifications() {
  const alerts = await getPredictiveStockAlerts();

  const existingUnread = await queryAll(
    `SELECT id, type, branch_id, product_id
     FROM notifications
     WHERE is_read = 0`
  );

  const hasUnread = (type, branchId, productId) =>
    existingUnread.some(
      (n) =>
        n.type === type &&
        (n.branch_id || null) === (branchId || null) &&
        (n.product_id || null) === (productId || null)
    );

  const insertSql = `INSERT INTO notifications (type, severity, title, message, branch_id, product_id)
     VALUES (?, ?, ?, ?, ?, ?)`;

  for (const alert of alerts.slice(0, 12)) {
    if (alert.status === 'out_of_stock') {
      if (!hasUnread('out_of_stock', alert.branch_id, alert.product_id)) {
        await execute(insertSql, [
          'out_of_stock',
          'critical',
          'Product Out of Stock',
          `${alert.product_name} (${alert.product_code}) is out of stock at ${alert.branch_name}.`,
          alert.branch_id,
          alert.product_id,
        ]);
      }
    } else if (
      alert.current_stock <= alert.reorder_level ||
      (alert.days_until_stockout !== null && alert.days_until_stockout <= 6)
    ) {
      if (!hasUnread('low_stock', alert.branch_id, alert.product_id)) {
        await execute(insertSql, [
          'low_stock',
          alert.severity === 'critical' ? 'critical' : 'warning',
          'Low Stock Alert',
          `${alert.product_name} at ${alert.branch_name}: Current Stock = ${alert.current_stock}. ${alert.prediction_text}`,
          alert.branch_id,
          alert.product_id,
        ]);
      }
      if (
        alert.days_until_stockout !== null &&
        alert.days_until_stockout <= 5 &&
        !hasUnread('restock_recommended', alert.branch_id, alert.product_id)
      ) {
        await execute(insertSql, [
          'restock_recommended',
          'warning',
          'Restock Recommended',
          `Recommended Action: Restock ${alert.product_name} at ${alert.branch_name} (+${alert.suggested_restock_qty} units) — projected shortage in ${alert.days_until_stockout} days.`,
          alert.branch_id,
          alert.product_id,
        ]);
      }
    }
  }

  const insights = await getSmartInsights();
  if (insights.bestSellerThisWeek) {
    const bs = insights.bestSellerThisWeek;
    if (!hasUnread('best_seller', null, bs.product_id)) {
      await execute(insertSql, [
        'best_seller',
        'success',
        'Best Seller This Week',
        `${bs.product_name} (${bs.product_code}) leads this week with ${bs.units_sold} units sold and ₦${Number(
          bs.revenue
        ).toLocaleString()} revenue.`,
        null,
        bs.product_id,
      ]);
    }
  }
}

module.exports = { syncAutomatedNotifications };
