const express = require('express');
const { authenticate } = require('../middleware/auth');
const {
  getExecutiveDashboardData,
  getPredictiveStockAlerts,
  getSalesForecast,
  getSmartInsights,
} = require('../services/analyticsService');

const router = express.Router();

router.get('/dashboard', authenticate, async (req, res) => {
  const { branchId = null, period = '30d' } = req.query;
  const data = await getExecutiveDashboardData(branchId || null, period);
  res.json(data);
});

router.get('/alerts', authenticate, async (req, res) => {
  const { branchId = null } = req.query;
  const alerts = await getPredictiveStockAlerts(branchId || null);
  res.json({ alerts });
});

router.get('/forecast', authenticate, async (req, res) => {
  const { branchId = null } = req.query;
  const forecast = await getSalesForecast(branchId || null);
  res.json({ forecast });
});

router.get('/insights', authenticate, async (req, res) => {
  const { branchId = null } = req.query;
  const insights = await getSmartInsights(branchId || null);
  res.json({ insights });
});

module.exports = router;
