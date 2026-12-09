import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Building2,
  DollarSign,
  Download,
  FileSpreadsheet,
  Package,
  Percent,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../api/client';
import { useBranches } from '../context/hooks';
import { exportExecutiveExcel, exportExecutivePdf } from '../utils/exportReports';
import { formatCompactNaira, formatNaira } from '../utils/format';

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-color)',
        borderRadius: 10,
        padding: '10px 12px',
        boxShadow: 'var(--shadow-md)',
        fontSize: 12.5,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 6 }}>{label}</div>
      {payload.map((entry, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 99,
              background: entry.color || entry.fill,
            }}
          />
          <span style={{ color: 'var(--text-muted)' }}>{entry.name}:</span>
          <strong style={{ marginLeft: 'auto' }}>
            {String(entry.name).includes('%') || String(entry.dataKey).includes('margin')
              ? `${entry.value}%`
              : String(entry.dataKey) === 'orders' || String(entry.dataKey) === 'units_sold'
                ? entry.value
                : formatNaira(entry.value)}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const { selectedBranchId, activeBranch } = useBranches();
  const [period, setPeriod] = useState('30d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = { period };
      if (selectedBranchId) params.branchId = selectedBranchId;
      const res = await api.get('/analytics/dashboard', { params });
      setData(res.data);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedBranchId, period]);

  useEffect(() => {
    let active = true;
    const params = { period };
    if (selectedBranchId) params.branchId = selectedBranchId;
    api
      .get('/analytics/dashboard', { params })
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        console.error('Failed to load dashboard:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedBranchId, period]);

  if (loading && !data) {
    return (
      <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading executive intelligence & predictive models...
      </div>
    );
  }

  const overview = data?.overviewCounts || {};
  const profit = data?.profitSummary || {};
  const alerts = data?.predictiveAlerts || [];
  const recommendations = data?.recommendations || [];
  const insights = data?.smartInsights || {};
  const forecast = data?.forecast || {};
  const staffPerformance = data?.staffPerformance || [];
  const charts = data?.charts || {};
  const branchScopeLabel = activeBranch ? activeBranch.name : 'All Store Locations';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Top Action & Filter Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Showing analytics for{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{branchScopeLabel}</strong>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {[
            ['7d', 'Last 7 Days'],
            ['30d', 'Last 30 Days'],
            ['90d', 'Last 90 Days'],
            ['all', 'All Time'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setPeriod(key)}
              className={`btn btn-sm ${period === key ? 'btn-primary' : 'btn-secondary'}`}
            >
              {label}
            </button>
          ))}
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => exportExecutiveExcel(data, branchScopeLabel)}
            title="Export Executive Report to Excel (.xlsx)"
          >
            <FileSpreadsheet size={14} /> Excel
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => exportExecutivePdf(data, branchScopeLabel)}
            title="Export Executive Report to PDF"
          >
            <Download size={14} /> PDF
          </button>
          <button className="btn btn-secondary btn-sm" onClick={loadDashboard} title="Refresh data">
            <RefreshCw size={14} />
          </button>
          <Link to="/pos" className="btn btn-primary btn-sm">
            + Record Sale
          </Link>
        </div>
      </div>

      {/* Operations Snapshot Strip (Today / Week / Month / Catalog) */}
      <div
        className="card"
        style={{
          padding: '14px 20px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 16,
        }}
      >
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Revenue Today
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {formatNaira(overview.revenue_today)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Revenue This Week
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {formatNaira(overview.revenue_this_week)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Revenue This Month
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {formatNaira(overview.revenue_this_month)}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Total Products
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {overview.total_products || 0} SKUs
          </div>
        </div>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Categories
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
            {overview.total_categories || 0} Active
          </div>
        </div>
      </div>

      {/* Feature 2: Profit Analytics Hero Cards */}
      <div className="grid-4">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Revenue</span>
            <div className="kpi-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <DollarSign size={18} />
            </div>
          </div>
          <div className="kpi-value">{formatNaira(profit.revenue)}</div>
          <div className="kpi-meta">
            <span>{profit.orders_count || 0} completed orders</span>
            <span>•</span>
            <span>{profit.units_sold || 0} units</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Cost of Goods (COGS)</span>
            <div className="kpi-icon" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
              <Wallet size={18} />
            </div>
          </div>
          <div className="kpi-value">{formatNaira(profit.cost)}</div>
          <div className="kpi-meta">
            Avg order value: <strong>{formatNaira(profit.avg_order_value)}</strong>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Net Gross Profit</span>
            <div className="kpi-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
              <TrendingUp size={18} />
            </div>
          </div>
          <div className="kpi-value" style={{ color: 'var(--success)' }}>
            {formatNaira(profit.profit)}
          </div>
          <div className="kpi-meta">
            <span className="badge badge-success">Revenue − Cost = Profit</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Profit Margin</span>
            <div className="kpi-icon" style={{ background: 'var(--info-soft)', color: 'var(--info)' }}>
              <Percent size={18} />
            </div>
          </div>
          <div className="kpi-value">{profit.margin || 0}%</div>
          <div className="kpi-meta">
            Inventory Value:{' '}
            <strong>{formatCompactNaira(charts.inventoryTotals?.retail_value || 0)}</strong>
          </div>
        </div>
      </div>

      {/* Feature 6: Sales Forecast + Feature 3: Smart Business Insights */}
      <div className="grid-12">
        <div
          className="card col-span-5"
          style={{
            background:
              'linear-gradient(135deg, rgba(79,70,229,0.12) 0%, rgba(14,165,233,0.08) 100%)',
            borderColor: 'var(--accent-soft)',
          }}
        >
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Sparkles size={17} color="var(--accent)" />
                AI Sales Forecast
              </h3>
              <p className="card-subtitle">Weighted trend projection from historical sales</p>
            </div>
            <span className={`badge ${forecast.growth_rate_pct >= 0 ? 'badge-success' : 'badge-warning'}`}>
              {forecast.growth_rate_pct >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
              {forecast.growth_rate_pct >= 0 ? '+' : ''}
              {forecast.growth_rate_pct}% vs prior month
            </span>
          </div>

          <div style={{ marginTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Expected Revenue Next Month
                </div>
                <div style={{ fontSize: 30, fontWeight: 800, color: 'var(--accent)', marginTop: 2 }}>
                  {formatNaira(forecast.expected_revenue_next_month)}
                </div>
              </div>
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Expected Next Week
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--info)' }}>
                  {formatNaira(forecast.expected_sales_next_week)}
                </div>
              </div>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 8 }}>
              Projected Profit: <strong style={{ color: 'var(--success)' }}>{formatNaira(forecast.expected_profit_next_month)}</strong>{' '}
              ({forecast.expected_margin_pct}% expected margin)
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Confidence Band: {formatCompactNaira(forecast.confidence_low)} –{' '}
              {formatCompactNaira(forecast.confidence_high)}
            </div>
          </div>

          <div style={{ marginTop: 18, height: 155 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthlyRevenue || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={56}
                />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="actual_revenue"
                  name="Actual Revenue"
                  stroke="#6366f1"
                  fill="#6366f1"
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="forecast_revenue"
                  name="Forecast Revenue"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.22}
                  strokeDasharray="5 5"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Feature 3: Smart Business Insights */}
        <div className="card col-span-7">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Award size={17} color="var(--warning)" />
                Smart Business Insights
              </h3>
              <p className="card-subtitle">Automated product velocity, margin & branch intelligence</p>
            </div>
          </div>

          <div className="grid-2">
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: 'var(--success-soft)',
                border: '1px solid rgba(16,185,129,0.22)',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--success)' }}>
                Top Selling Product (30d)
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, marginTop: 6 }}>
                {insights.topSellingProduct?.product_name || 'No sales yet'}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                Generated Revenue:{' '}
                <strong>{formatNaira(insights.topSellingProduct?.revenue || 0)}</strong>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {insights.topSellingProduct?.units_sold || 0} units sold • Profit:{' '}
                {formatNaira(insights.topSellingProduct?.profit || 0)}
              </div>
            </div>

            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: 'var(--warning-soft)',
                border: '1px solid rgba(245,158,11,0.22)',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--warning)' }}>
                Slow Moving Product
              </div>
              {insights.slowMovingProducts?.[0] ? (
                <>
                  <div style={{ fontSize: 17, fontWeight: 800, marginTop: 6 }}>
                    {insights.slowMovingProducts[0].product_name}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    <strong>{insights.slowMovingProducts[0].insight_text}</strong>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {insights.slowMovingProducts[0].stock_on_hand} units on hand (
                    {formatNaira(insights.slowMovingProducts[0].tied_up_capital)} tied up)
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 13, marginTop: 8, color: 'var(--text-secondary)' }}>
                  All stocked items have active sales in the last 30 days.
                </div>
              )}
            </div>

            <div
              style={{
                padding: 15,
                borderRadius: 12,
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border-color)',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                Best Seller This Week
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 700, marginTop: 5 }}>
                {insights.bestSellerThisWeek?.product_name || 'N/A'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                {insights.bestSellerThisWeek
                  ? `${insights.bestSellerThisWeek.units_sold} units • ${formatNaira(insights.bestSellerThisWeek.revenue)}`
                  : 'No sales recorded this week'}
              </div>
            </div>

            <div
              style={{
                padding: 15,
                borderRadius: 12,
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border-color)',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--info)' }}>
                Leading Branch & Top Margin
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 700, marginTop: 5 }}>
                {insights.topBranch?.branch_name || 'N/A'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                30d Revenue: {formatNaira(insights.topBranch?.revenue || 0)} • Best Margin:{' '}
                {insights.highestMarginProduct?.product_name} ({insights.highestMarginProduct?.margin_pct}%)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Feature 1: Predictive Low-Stock Alerts */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <ShieldAlert size={18} color="var(--danger)" />
              Predictive Low-Stock Alerts
            </h3>
            <p className="card-subtitle">
              Real-time stockout countdown computed from 30-day branch sales velocity
            </p>
          </div>
          <Link to="/inventory" className="btn btn-secondary btn-sm">
            Manage Stock <ArrowUpRight size={14} />
          </Link>
        </div>

        {alerts.length === 0 ? (
          <div style={{ padding: 20, textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>
            All inventory levels are healthy across selected branches.
          </div>
        ) : (
          <div className="grid-3">
            {alerts.slice(0, 6).map((alert) => (
              <div
                key={`${alert.branch_id}-${alert.product_id}`}
                style={{
                  padding: 15,
                  borderRadius: 12,
                  border: `1px solid ${
                    alert.severity === 'critical' ? 'rgba(220,38,38,0.35)' : 'rgba(217,119,6,0.35)'
                  }`,
                  background:
                    alert.severity === 'critical' ? 'var(--danger-soft)' : 'var(--warning-soft)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="mono" style={{ fontSize: 11.5, fontWeight: 700 }}>
                    {alert.product_code}
                  </span>
                  <span className={`badge ${alert.severity === 'critical' ? 'badge-danger' : 'badge-warning'}`}>
                    <AlertTriangle size={12} />
                    {alert.status === 'out_of_stock'
                      ? 'Out of Stock'
                      : alert.days_until_stockout !== null
                        ? `${alert.days_until_stockout}d left`
                        : 'Low Stock'}
                  </span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{alert.product_name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  <Building2 size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {alert.branch_name}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--bg-surface)',
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <strong>Current Stock = {alert.current_stock}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>
                      (Avg {alert.avg_daily_sales}/day)
                    </span>
                  </div>
                  <div
                    style={{
                      marginTop: 3,
                      fontWeight: 600,
                      color: alert.severity === 'critical' ? 'var(--danger)' : 'var(--warning)',
                    }}
                  >
                    {alert.prediction_text}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Feature 10: Executive Dashboard Charts (Daily, Weekly, Monthly, Top Products, Inventory Value, Profit Trends) */}
      <div className="grid-2">
        {/* 1. Daily Sales */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Daily Sales (Last 14 Days)</h3>
              <p className="card-subtitle">Daily revenue vs net profit</p>
            </div>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.dailySales || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={56}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="#6366f1"
                  fill="#6366f1"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  name="Profit"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Weekly Sales */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Weekly Sales (Last 8 Weeks)</h3>
              <p className="card-subtitle">Weekly revenue, cost, and profit breakdown</p>
            </div>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.weeklySales || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={56}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar dataKey="revenue" name="Revenue" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit" name="Profit" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Monthly Revenue + Forecast */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Monthly Revenue & Projection</h3>
              <p className="card-subtitle">6-month revenue history with next-quarter forecast</p>
            </div>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthlyRevenue || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={56}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar dataKey="actual_revenue" name="Actual Revenue" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="forecast_revenue" name="Forecast Revenue" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Top Products */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Top Products by Revenue</h3>
              <p className="card-subtitle">Highest-performing SKUs in selected period</p>
            </div>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.topProducts || []} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar dataKey="revenue" name="Revenue" fill="#6366f1" radius={[0, 6, 6, 0]} />
                <Bar dataKey="profit" name="Profit" fill="#10b981" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Inventory Value by Branch & Category */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Package size={16} color="var(--accent)" />
                Inventory Value Across Branches
              </h3>
              <p className="card-subtitle">
                Total Retail Value: {formatNaira(charts.inventoryTotals?.retail_value)} • Cost:{' '}
                {formatNaira(charts.inventoryTotals?.cost_value)}
              </p>
            </div>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.inventoryByBranch || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="branch_name" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} />
                <YAxis
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={56}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar dataKey="cost_value" name="Cost Value" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                <Bar dataKey="retail_value" name="Retail Value" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6. Profit Trends (Profit & Margin %) */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Profit & Margin Trends (14 Days)</h3>
              <p className="card-subtitle">Daily gross profit alongside profit margin percentage</p>
            </div>
          </div>
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={charts.profitTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--chart-tick)', fontSize: 11 }} />
                <YAxis
                  yAxisId="left"
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={56}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 60]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  width={42}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar yAxisId="left" dataKey="profit" name="Profit" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="margin"
                  name="Margin %"
                  stroke="#ec4899"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Smart Recommendations & Staff Performance Tracking */}
      <div className="grid-12">
        <div className="card col-span-6">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Sparkles size={17} color="var(--accent)" />
                Smart Restock Recommendations
              </h3>
              <p className="card-subtitle">Automated replenishment actions from run-out predictions</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {recommendations.map((rec, i) => (
              <div
                key={i}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                    Recommended Action: {rec.action_title}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {rec.action_detail}
                  </div>
                </div>
                <span className={`badge ${rec.severity === 'critical' ? 'badge-danger' : 'badge-warning'}`}>
                  +{rec.suggested_restock_qty} units
                </span>
              </div>
            ))}
            {recommendations.length === 0 && (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                No urgent restock actions required right now.
              </div>
            )}
          </div>
        </div>

        <div className="card col-span-6">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Users size={17} color="var(--info)" />
                Staff Performance Tracking
              </h3>
              <p className="card-subtitle">Sales revenue, transactions, and profit per team member</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Branch</th>
                  <th>Transactions</th>
                  <th>Total Sales</th>
                  <th>Profit</th>
                </tr>
              </thead>
              <tbody>
                {staffPerformance.map((st) => (
                  <tr key={st.user_id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{st.staff_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        {st.role}
                      </div>
                    </td>
                    <td style={{ fontSize: 12.5 }}>{st.branch_name || 'All'}</td>
                    <td>{st.transactions}</td>
                    <td style={{ fontWeight: 700 }}>{formatNaira(st.total_sales)}</td>
                    <td style={{ color: 'var(--success)', fontWeight: 700 }}>
                      {formatNaira(st.total_profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Category Performance Chart & Inventory Valuation Table */}
      <div className="grid-12">
        <div className="card col-span-5">
          <div className="card-header">
            <div>
              <h3 className="card-title">Category Performance</h3>
              <p className="card-subtitle">Revenue & profit contribution by category</p>
            </div>
          </div>
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.categoryRevenue || []} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatCompactNaira(v)}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={135}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar dataKey="revenue" name="Revenue" fill="#6366f1" radius={[0, 6, 6, 0]} />
                <Bar dataKey="profit" name="Profit" fill="#10b981" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card col-span-7">
          <div className="card-header">
            <div>
              <h3 className="card-title">Category Inventory Valuation</h3>
              <p className="card-subtitle">Stock distribution and revenue contribution by category</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Units</th>
                  <th>Cost Value</th>
                  <th>Retail Value</th>
                  <th>Sold</th>
                  <th>Revenue</th>
                  <th>Profit</th>
                </tr>
              </thead>
              <tbody>
                {(charts.inventoryByCategory || []).map((cat) => {
                  const revRow = (charts.categoryRevenue || []).find((r) => r.category === cat.category);
                  return (
                    <tr key={cat.category}>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 99,
                              background: cat.color || '#6366f1',
                            }}
                          />
                          {cat.category}
                        </span>
                      </td>
                      <td>{cat.total_units}</td>
                      <td>{formatNaira(cat.cost_value)}</td>
                      <td style={{ fontWeight: 600 }}>{formatNaira(cat.retail_value)}</td>
                      <td>{revRow?.units_sold || 0}</td>
                      <td style={{ fontWeight: 700 }}>{formatNaira(revRow?.revenue || 0)}</td>
                      <td style={{ color: 'var(--success)', fontWeight: 700 }}>
                        {formatNaira(revRow?.profit || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
