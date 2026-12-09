const express = require('express');
const { authenticate } = require('../middleware/auth');
const {
  getExecutiveDashboardData,
  getPredictiveStockAlerts,
  getSalesForecast,
  getSmartInsights,
} = require('../services/analyticsService');

const router = express.Router();

router.get('/dashboard', authenticate, (req, res) => {
  const { branchId = null, period = '30d' } = req.query;
  const data = getExecutiveDashboardData(branchId || null, period);
  res.json(data);
});

router.get('/alerts', authenticate, (req, res) => {
  const { branchId = null } = req.query;
  const alerts = getPredictiveStockAlerts(branchId || null);
  res.json({ alerts });
});

router.get('/forecast', authenticate, (req, res) => {
  const { branchId = null } = req.query;
  const forecast = getSalesForecast(branchId || null);
  res.json({ forecast });
});

router.get('/insights', authenticate, (req, res) => {
  const { branchId = null } = req.query;
  const insights = getSmartInsights(branchId || null);
  res.json({ insights });
});

module.exports = router;
