const { queryAll, queryOne } = require('../config/db');

function formatLocalDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getStartDateForPeriod(period) {
  const now = new Date();
  if (period === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return formatLocalDate(d) + ' 00:00:00';
  }
  if (period === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return formatLocalDate(d) + ' 00:00:00';
  }
  if (period === '90d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 89);
    return formatLocalDate(d) + ' 00:00:00';
  }
  return null;
}

async function getPredictiveStockAlerts(branchId = null) {
  const params = [];
  let branchFilter = '';
  if (branchId) {
    branchFilter = 'AND bi.branch_id = ?';
    params.push(Number(branchId));
  }

  const rows = await queryAll(
    `SELECT
        bi.branch_id,
        b.name AS branch_name,
        b.code AS branch_code,
        p.id AS product_id,
        p.product_code,
        p.barcode,
        p.name AS product_name,
        p.reorder_level,
        p.cost_price,
        p.selling_price,
        c.name AS category_name,
        bi.quantity AS current_stock,
        COALESCE((
          SELECT SUM(si.quantity)
          FROM sale_items si
          JOIN sales s ON s.id = si.sale_id
          WHERE si.product_id = p.id
            AND s.branch_id = bi.branch_id
            AND s.created_at >= datetime('now', '-30 days')
        ), 0) AS sold_last_30d
      FROM branch_inventory bi
      JOIN branches b ON b.id = bi.branch_id
      JOIN products p ON p.id = bi.product_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_active = 1 AND b.is_active = 1 ${branchFilter}
      ORDER BY bi.quantity ASC, sold_last_30d DESC`,
    params
  );

  const alerts = [];
  for (const row of rows) {
    const avgDailySales = row.sold_last_30d / 30;
    const daysUntilStockout =
      row.current_stock === 0
        ? 0
        : avgDailySales > 0
          ? Math.max(1, Math.round(row.current_stock / avgDailySales))
          : null;

    const isOutOfStock = row.current_stock === 0;
    const isLowThreshold = row.current_stock <= row.reorder_level;
    const isPredictiveRisk = daysUntilStockout !== null && daysUntilStockout <= 10;

    if (isOutOfStock || isLowThreshold || isPredictiveRisk) {
      let severity = 'warning';
      let predictionText = '';

      if (isOutOfStock) {
        severity = 'critical';
        predictionText = 'Out of stock! Immediate restock required.';
      } else if (daysUntilStockout !== null) {
        if (daysUntilStockout <= 4) severity = 'critical';
        predictionText = `Based on sales trends: Stock may run out in ${daysUntilStockout} ${
          daysUntilStockout === 1 ? 'day' : 'days'
        }.`;
      } else {
        predictionText = 'Stock is at or below reorder threshold (no sales in last 30 days).';
      }

      alerts.push({
        branch_id: row.branch_id,
        branch_name: row.branch_name,
        branch_code: row.branch_code,
        product_id: row.product_id,
        product_code: row.product_code,
        barcode: row.barcode,
        product_name: row.product_name,
        category_name: row.category_name || 'General',
        current_stock: row.current_stock,
        reorder_level: row.reorder_level,
        sold_last_30d: row.sold_last_30d,
        avg_daily_sales: Number(avgDailySales.toFixed(2)),
        days_until_stockout: daysUntilStockout,
        severity,
        status: isOutOfStock ? 'out_of_stock' : 'low_stock',
        prediction_text: predictionText,
        suggested_restock_qty: Math.max(
          1,
          Math.max(row.reorder_level * 2, Math.ceil(avgDailySales * 21)) - row.current_stock
        ),
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.current_stock === 0 && b.current_stock !== 0) return -1;
    if (b.current_stock === 0 && a.current_stock !== 0) return 1;
    const da = a.days_until_stockout ?? 9999;
    const dbVal = b.days_until_stockout ?? 9999;
    return da - dbVal;
  });

  return alerts;
}

async function getProfitSummary(branchId = null, period = '30d') {
  const conditions = ['1=1'];
  const params = [];

  if (branchId) {
    conditions.push('branch_id = ?');
    params.push(Number(branchId));
  }

  const startDate = getStartDateForPeriod(period);
  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  const where = conditions.join(' AND ');
  const summary =
    (await queryOne(
      `SELECT
        COUNT(*) AS orders_count,
        COALESCE(SUM(total_revenue), 0) AS revenue,
        COALESCE(SUM(total_cost), 0) AS cost,
        COALESCE(SUM(total_profit), 0) AS profit
       FROM sales
       WHERE ${where}`,
      params
    )) || {};

  const unitsRow =
    (await queryOne(
      `SELECT COALESCE(SUM(si.quantity), 0) AS units_sold
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE ${conditions.map((c) => (c === '1=1' ? '1=1' : 's.' + c)).join(' AND ')}`,
      params
    )) || {};

  const revenue = Number(summary.revenue || 0);
  const cost = Number(summary.cost || 0);
  const profit = Number(summary.profit || 0);
  const margin = revenue > 0 ? Number(((profit / revenue) * 100).toFixed(1)) : 0;
  const ordersCount = Number(summary.orders_count || 0);
  const avgOrderValue = ordersCount > 0 ? Math.round(revenue / ordersCount) : 0;

  return {
    revenue: Math.round(revenue),
    cost: Math.round(cost),
    profit: Math.round(profit),
    margin,
    orders_count: ordersCount,
    units_sold: Number(unitsRow.units_sold || 0),
    avg_order_value: avgOrderValue,
  };
}

async function getSmartInsights(branchId = null) {
  const branchCond = branchId ? 'AND s.branch_id = ?' : '';
  const branchParams = branchId ? [Number(branchId)] : [];

  const slowInvCond = branchId ? 'AND bi.branch_id = ?' : '';
  const [recentTopSelling, bestSellerThisWeek, slowMoving, highestMargin, topBranch] =
    await Promise.all([
      queryOne(
        `SELECT
          p.id AS product_id,
          p.product_code,
          p.name AS product_name,
          c.name AS category_name,
          SUM(si.quantity) AS units_sold,
          SUM(si.line_revenue) AS revenue,
          SUM(si.line_profit) AS profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         JOIN products p ON p.id = si.product_id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE s.created_at >= datetime('now', '-30 days') ${branchCond}
         GROUP BY p.id
         ORDER BY revenue DESC
         LIMIT 1`,
        branchParams
      ),
      queryOne(
        `SELECT
          p.id AS product_id,
          p.product_code,
          p.name AS product_name,
          SUM(si.quantity) AS units_sold,
          SUM(si.line_revenue) AS revenue,
          SUM(si.line_profit) AS profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         JOIN products p ON p.id = si.product_id
         WHERE s.created_at >= datetime('now', '-7 days') ${branchCond}
         GROUP BY p.id
         ORDER BY units_sold DESC, revenue DESC
         LIMIT 1`,
        branchParams
      ),
      queryAll(
        `SELECT
          p.id AS product_id,
          p.product_code,
          p.name AS product_name,
          c.name AS category_name,
          SUM(bi.quantity) AS stock_on_hand,
          SUM(bi.quantity * p.cost_price) AS tied_up_capital,
          (
            SELECT MAX(s2.created_at)
            FROM sale_items si2
            JOIN sales s2 ON s2.id = si2.sale_id
            WHERE si2.product_id = p.id ${branchId ? 'AND s2.branch_id = ?' : ''}
          ) AS last_sold_at
         FROM products p
         JOIN branch_inventory bi ON bi.product_id = p.id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.is_active = 1 ${slowInvCond}
           AND NOT EXISTS (
             SELECT 1
             FROM sale_items si
             JOIN sales s ON s.id = si.sale_id
             WHERE si.product_id = p.id
               AND s.created_at >= datetime('now', '-30 days')
               ${branchCond}
           )
         GROUP BY p.id
         HAVING stock_on_hand > 0
         ORDER BY tied_up_capital DESC
         LIMIT 5`,
        branchId ? [Number(branchId), Number(branchId), Number(branchId)] : []
      ),
      queryOne(
        `SELECT
          p.id AS product_id,
          p.product_code,
          p.name AS product_name,
          p.cost_price,
          p.selling_price,
          ROUND(((p.selling_price - p.cost_price) / NULLIF(p.selling_price, 0)) * 100, 1) AS margin_pct
         FROM products p
         WHERE p.is_active = 1 AND p.selling_price > 0
         ORDER BY margin_pct DESC
         LIMIT 1`
      ),
      queryOne(
        `SELECT
          b.id AS branch_id,
          b.name AS branch_name,
          b.city,
          COUNT(s.id) AS orders_count,
          COALESCE(SUM(s.total_revenue), 0) AS revenue,
          COALESCE(SUM(s.total_profit), 0) AS profit
         FROM branches b
         LEFT JOIN sales s ON s.branch_id = b.id AND s.created_at >= datetime('now', '-30 days')
         WHERE b.is_active = 1
         GROUP BY b.id
         ORDER BY revenue DESC
         LIMIT 1`
      ),
    ]);

  let topSelling = recentTopSelling;
  if (!topSelling) {
    topSelling = await queryOne(
      `SELECT
          p.id AS product_id,
          p.product_code,
          p.name AS product_name,
          c.name AS category_name,
          SUM(si.quantity) AS units_sold,
          SUM(si.line_revenue) AS revenue,
          SUM(si.line_profit) AS profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         JOIN products p ON p.id = si.product_id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE 1=1 ${branchCond}
         GROUP BY p.id
         ORDER BY revenue DESC
         LIMIT 1`,
      branchParams
    );
  }

  return {
    topSellingProduct: topSelling
      ? {
          ...topSelling,
          revenue: Math.round(topSelling.revenue),
          profit: Math.round(topSelling.profit),
        }
      : null,
    bestSellerThisWeek: bestSellerThisWeek
      ? {
          ...bestSellerThisWeek,
          revenue: Math.round(bestSellerThisWeek.revenue),
          profit: Math.round(bestSellerThisWeek.profit),
        }
      : null,
    slowMovingProducts: slowMoving.map((item) => {
      let daysSince = 30;
      if (item.last_sold_at) {
        const diffMs = Date.now() - new Date(item.last_sold_at.replace(' ', 'T')).getTime();
        daysSince = Math.max(30, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      }
      return {
        ...item,
        tied_up_capital: Math.round(item.tied_up_capital),
        days_without_sale: daysSince,
        insight_text: `No sales in ${daysSince} days`,
      };
    }),
    highestMarginProduct: highestMargin || null,
    topBranch: topBranch
      ? {
          ...topBranch,
          revenue: Math.round(topBranch.revenue),
          profit: Math.round(topBranch.profit),
        }
      : null,
  };
}

async function getSalesForecast(branchId = null) {
  const branchCond = branchId ? 'WHERE branch_id = ?' : '';
  const params = branchId ? [Number(branchId)] : [];

  const monthlyRows = await queryAll(
    `SELECT
        strftime('%Y-%m', created_at) AS month_key,
        COALESCE(SUM(total_revenue), 0) AS revenue,
        COALESCE(SUM(total_cost), 0) AS cost,
        COALESCE(SUM(total_profit), 0) AS profit,
        COUNT(*) AS orders_count
       FROM sales
       ${branchCond}
       GROUP BY strftime('%Y-%m', created_at)
       ORDER BY month_key ASC`,
    params
  );

  // Build last 6 months series
  const now = new Date();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const rowMap = new Map(monthlyRows.map((r) => [r.month_key, r]));

  const historical = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    const match = rowMap.get(key);
    let rev = match ? Math.round(match.revenue) : 0;
    let cost = match ? Math.round(match.cost) : 0;
    let prof = match ? Math.round(match.profit) : 0;

    // If current month is still early in the month (e.g. day 2), project run-rate for forecasting math
    let runRateRev = rev;
    if (i === 0) {
      const dayOfMonth = Math.max(1, now.getDate());
      const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      if (dayOfMonth < daysInMonth && rev > 0) {
        runRateRev = Math.round((rev / dayOfMonth) * daysInMonth);
      }
    }

    historical.push({
      month_key: key,
      label,
      revenue: rev,
      run_rate_revenue: runRateRev,
      cost,
      profit: prof,
      orders_count: match ? match.orders_count : 0,
      is_forecast: false,
    });
  }

  // Linear regression + weighted average over completed / run-rate months
  const seriesForModel = historical.map((m) => (m.run_rate_revenue > 0 ? m.run_rate_revenue : m.revenue));
  const n = seriesForModel.length;
  let sumX = 0,
    sumY = 0,
    sumXY = 0,
    sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += seriesForModel[i];
    sumXY += i * seriesForModel[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;

  // Weighted average favoring recent 3 months
  const recent3 = seriesForModel.slice(-3);
  const weightedAvg =
    recent3.length === 3
      ? recent3[0] * 0.2 + recent3[1] * 0.35 + recent3[2] * 0.45
      : sumY / Math.max(1, n);

  const regressionNext = Math.max(0, intercept + slope * n);
  const expectedRevenueNextMonth = Math.max(
    0,
    Math.round(weightedAvg * 0.55 + regressionNext * 0.45)
  );

  // Average margin over recent history
  const totalHistRev = historical.reduce((acc, m) => acc + m.revenue, 0);
  const totalHistProfit = historical.reduce((acc, m) => acc + m.profit, 0);
  const avgMargin = totalHistRev > 0 ? totalHistProfit / totalHistRev : 0.32;
  const expectedProfitNextMonth = Math.round(expectedRevenueNextMonth * avgMargin);
  const expectedCostNextMonth = expectedRevenueNextMonth - expectedProfitNextMonth;

  const prevFullMonthRev = seriesForModel[n - 2] || seriesForModel[n - 1] || 1;
  const growthRatePct =
    prevFullMonthRev > 0
      ? Number((((expectedRevenueNextMonth - prevFullMonthRev) / prevFullMonthRev) * 100).toFixed(1))
      : 0;

  const forecastMonths = [];
  for (let f = 1; f <= 3; f++) {
    const d = new Date(now.getFullYear(), now.getMonth() + f, 1);
    const label = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    const projectedRev = Math.max(
      0,
      Math.round(expectedRevenueNextMonth + slope * (f - 1) * 0.7)
    );
    forecastMonths.push({
      month_key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: `${label} (Est.)`,
      revenue: null,
      forecast_revenue: projectedRev,
      forecast_profit: Math.round(projectedRev * avgMargin),
      is_forecast: true,
    });
  }

  return {
    expected_revenue_next_month: expectedRevenueNextMonth,
    expected_sales_next_week: Math.round(expectedRevenueNextMonth / 4.33),
    expected_cost_next_month: expectedCostNextMonth,
    expected_profit_next_month: expectedProfitNextMonth,
    expected_margin_pct: Number((avgMargin * 100).toFixed(1)),
    growth_rate_pct: growthRatePct,
    trend_direction: growthRatePct >= 0 ? 'up' : 'down',
    confidence_low: Math.round(expectedRevenueNextMonth * 0.9),
    confidence_high: Math.round(expectedRevenueNextMonth * 1.12),
    chart_series: [
      ...historical.map((h) => ({
        label: h.label,
        actual_revenue: h.revenue,
        actual_profit: h.profit,
        forecast_revenue: null,
      })),
      ...forecastMonths.map((f) => ({
        label: f.label,
        actual_revenue: null,
        actual_profit: null,
        forecast_revenue: f.forecast_revenue,
      })),
    ],
  };
}

async function getExecutiveDashboardData(branchId = null, period = '30d') {
  const branchCond = branchId ? 'AND s.branch_id = ?' : '';
  const branchParams = branchId ? [Number(branchId)] : [];

  // 1. Daily Sales (last 14 days)
  const dailyRaw = await queryAll(
    `SELECT
        date(s.created_at) AS day,
        COUNT(*) AS orders,
        COALESCE(SUM(s.total_revenue), 0) AS revenue,
        COALESCE(SUM(s.total_cost), 0) AS cost,
        COALESCE(SUM(s.total_profit), 0) AS profit
       FROM sales s
       WHERE s.created_at >= datetime('now', '-13 days') ${branchCond}
       GROUP BY date(s.created_at)
       ORDER BY day ASC`,
    branchParams
  );

  const dailyMap = new Map(dailyRaw.map((r) => [r.day, r]));
  const dailySales = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = formatLocalDate(d);
    const shortLabel = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const row = dailyMap.get(key);
    const rev = row ? Math.round(row.revenue) : 0;
    const prof = row ? Math.round(row.profit) : 0;
    dailySales.push({
      date: key,
      label: shortLabel,
      orders: row ? row.orders : 0,
      revenue: rev,
      cost: row ? Math.round(row.cost) : 0,
      profit: prof,
      margin: rev > 0 ? Number(((prof / rev) * 100).toFixed(1)) : 0,
    });
  }

  // 2. Weekly Sales (last 8 weeks, parallelized)
  const weekWindows = [];
  for (let w = 7; w >= 0; w--) {
    const end = new Date();
    end.setDate(end.getDate() - w * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    weekWindows.push({
      start,
      startStr: formatLocalDate(start) + ' 00:00:00',
      endStr: formatLocalDate(end) + ' 23:59:59',
    });
  }

  const startPeriod = getStartDateForPeriod(period);
  const periodCond = startPeriod ? 'AND s.created_at >= ?' : '';
  const topProdParams = [];
  if (startPeriod) topProdParams.push(startPeriod);
  if (branchId) topProdParams.push(Number(branchId));

  const invBranchCond = branchId ? 'AND bi.branch_id = ?' : '';
  const invParams = branchId ? [Number(branchId)] : [];
  const branchWhereOnly = branchId ? 'AND branch_id = ?' : '';

  const [
    weeklyRows,
    topProducts,
    inventoryByBranch,
    inventoryByCategory,
    forecast,
    profitSummary,
    predictiveAlerts,
    smartInsights,
    categoryRevenue,
    todayRevenueRow,
    weekRevenueRow,
    monthRevenueRow,
    totalProductsRow,
    totalCategoriesRow,
    staffPerformance,
  ] = await Promise.all([
    Promise.all(
      weekWindows.map((win) =>
        queryOne(
          `SELECT
            COUNT(*) AS orders,
            COALESCE(SUM(s.total_revenue), 0) AS revenue,
            COALESCE(SUM(s.total_cost), 0) AS cost,
            COALESCE(SUM(s.total_profit), 0) AS profit
           FROM sales s
           WHERE s.created_at BETWEEN ? AND ? ${branchCond}`,
          [win.startStr, win.endStr, ...branchParams]
        )
      )
    ),
    queryAll(
      `SELECT
          p.id,
          p.product_code,
          p.name,
          SUM(si.quantity) AS units_sold,
          ROUND(SUM(si.line_revenue)) AS revenue,
          ROUND(SUM(si.line_cost)) AS cost,
          ROUND(SUM(si.line_profit)) AS profit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         JOIN products p ON p.id = si.product_id
         WHERE 1=1 ${periodCond} ${branchCond}
         GROUP BY p.id
         ORDER BY revenue DESC
         LIMIT 7`,
      topProdParams
    ),
    queryAll(
      `SELECT
          b.id AS branch_id,
          b.name AS branch_name,
          b.city,
          COALESCE(SUM(bi.quantity), 0) AS total_units,
          ROUND(COALESCE(SUM(bi.quantity * p.cost_price), 0)) AS cost_value,
          ROUND(COALESCE(SUM(bi.quantity * p.selling_price), 0)) AS retail_value,
          ROUND(COALESCE(SUM(bi.quantity * (p.selling_price - p.cost_price)), 0)) AS potential_profit
         FROM branches b
         LEFT JOIN branch_inventory bi ON bi.branch_id = b.id
         LEFT JOIN products p ON p.id = bi.product_id AND p.is_active = 1
         WHERE b.is_active = 1
         GROUP BY b.id
         ORDER BY retail_value DESC`
    ),
    queryAll(
      `SELECT
          COALESCE(c.name, 'Uncategorized') AS category,
          COALESCE(c.color, '#6366f1') AS color,
          COALESCE(SUM(bi.quantity), 0) AS total_units,
          ROUND(COALESCE(SUM(bi.quantity * p.cost_price), 0)) AS cost_value,
          ROUND(COALESCE(SUM(bi.quantity * p.selling_price), 0)) AS retail_value
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         JOIN branch_inventory bi ON bi.product_id = p.id
         WHERE p.is_active = 1 ${invBranchCond}
         GROUP BY c.id
         ORDER BY retail_value DESC`,
      invParams
    ),
    getSalesForecast(branchId),
    getProfitSummary(branchId, period),
    getPredictiveStockAlerts(branchId),
    getSmartInsights(branchId),
    queryAll(
      `SELECT
          COALESCE(c.name, 'Uncategorized') AS category,
          COALESCE(c.color, '#6366f1') AS color,
          ROUND(SUM(si.line_revenue)) AS revenue,
          ROUND(SUM(si.line_profit)) AS profit,
          SUM(si.quantity) AS units_sold
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         JOIN products p ON p.id = si.product_id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE 1=1 ${periodCond} ${branchCond}
         GROUP BY c.id
         ORDER BY revenue DESC`,
      topProdParams
    ),
    queryOne(
      `SELECT COALESCE(ROUND(SUM(total_revenue)), 0) AS rev, COALESCE(ROUND(SUM(total_profit)), 0) AS prof
       FROM sales WHERE date(created_at) = date('now') ${branchWhereOnly}`,
      branchParams
    ),
    queryOne(
      `SELECT COALESCE(ROUND(SUM(total_revenue)), 0) AS rev
       FROM sales WHERE created_at >= datetime('now', '-7 days') ${branchWhereOnly}`,
      branchParams
    ),
    queryOne(
      `SELECT COALESCE(ROUND(SUM(total_revenue)), 0) AS rev
       FROM sales WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now') ${branchWhereOnly}`,
      branchParams
    ),
    queryOne('SELECT COUNT(*) AS cnt FROM products WHERE is_active = 1'),
    queryOne('SELECT COUNT(*) AS cnt FROM categories'),
    queryAll(
      `SELECT
          u.id AS user_id,
          u.name AS staff_name,
          u.role,
          b.name AS branch_name,
          COUNT(s.id) AS transactions,
          COALESCE(ROUND(SUM(s.total_revenue)), 0) AS total_sales,
          COALESCE(ROUND(SUM(s.total_profit)), 0) AS total_profit,
          COALESCE((
            SELECT SUM(si.quantity)
            FROM sale_items si
            JOIN sales s2 ON s2.id = si.sale_id
            WHERE s2.cashier_id = u.id ${periodCond.replace(/s\./g, 's2.')} ${branchId ? 'AND s2.branch_id = ?' : ''}
          ), 0) AS units_sold
         FROM users u
         LEFT JOIN branches b ON b.id = u.branch_id
         LEFT JOIN sales s ON s.cashier_id = u.id ${periodCond} ${branchCond}
         WHERE u.is_active = 1
         GROUP BY u.id
         ORDER BY total_sales DESC`,
      [...topProdParams, ...topProdParams]
    ),
  ]);

  const weeklySales = weekWindows.map((win, idx) => {
    const row = weeklyRows[idx] || { orders: 0, revenue: 0, cost: 0, profit: 0 };
    return {
      label: `${win.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
      orders: Number(row.orders || 0),
      revenue: Math.round(row.revenue || 0),
      cost: Math.round(row.cost || 0),
      profit: Math.round(row.profit || 0),
    };
  });

  const inventoryTotals = inventoryByCategory.reduce(
    (acc, item) => ({
      total_units: acc.total_units + Number(item.total_units || 0),
      cost_value: acc.cost_value + Number(item.cost_value || 0),
      retail_value: acc.retail_value + Number(item.retail_value || 0),
    }),
    { total_units: 0, cost_value: 0, retail_value: 0 }
  );

  const todayRevenue = todayRevenueRow || { rev: 0, prof: 0 };
  const weekRevenue = weekRevenueRow || { rev: 0 };
  const monthRevenue = monthRevenueRow || { rev: 0 };
  const totalProducts = Number(totalProductsRow?.cnt || 0);
  const totalCategories = Number(totalCategoriesRow?.cnt || 0);

  // 10. Smart Recommendations
  const recommendations = predictiveAlerts.slice(0, 6).map((a) => ({
    product_id: a.product_id,
    product_code: a.product_code,
    product_name: a.product_name,
    branch_id: a.branch_id,
    branch_name: a.branch_name,
    current_stock: a.current_stock,
    days_until_stockout: a.days_until_stockout,
    suggested_restock_qty: a.suggested_restock_qty,
    action_title: `Restock ${a.product_name}`,
    action_detail:
      a.days_until_stockout === 0
        ? `Out of stock at ${a.branch_name} — replenish +${a.suggested_restock_qty} units immediately`
        : a.days_until_stockout !== null
          ? `Projected shortage in ${a.days_until_stockout} days at ${a.branch_name} (+${a.suggested_restock_qty} units recommended)`
          : `Below reorder threshold (${a.current_stock}/${a.reorder_level}) at ${a.branch_name}`,
    severity: a.severity,
  }));

  return {
    overviewCounts: {
      total_products: totalProducts,
      total_categories: totalCategories,
      revenue_today: todayRevenue.rev,
      profit_today: todayRevenue.prof,
      revenue_this_week: weekRevenue.rev,
      revenue_this_month: monthRevenue.rev,
    },
    profitSummary,
    predictiveAlerts,
    recommendations,
    smartInsights,
    forecast,
    staffPerformance,
    charts: {
      dailySales,
      weeklySales,
      monthlyRevenue: forecast.chart_series,
      topProducts,
      inventoryByBranch,
      inventoryByCategory,
      inventoryTotals,
      profitTrends: dailySales,
      categoryRevenue,
    },
  };
}

module.exports = {
  getPredictiveStockAlerts,
  getProfitSummary,
  getSmartInsights,
  getSalesForecast,
  getExecutiveDashboardData,
};
