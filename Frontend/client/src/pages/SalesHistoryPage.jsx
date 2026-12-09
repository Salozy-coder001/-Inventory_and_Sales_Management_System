import { useEffect, useState } from 'react';
import { FileSpreadsheet, Filter, Receipt, Search } from 'lucide-react';
import api from '../api/client';
import { ReceiptModal } from '../components/ReceiptModal';
import { useBranches } from '../context/hooks';
import { exportRowsToExcel } from '../utils/exportReports';
import { formatDateTime, formatNaira } from '../utils/format';

export function SalesHistoryPage() {
  const { selectedBranchId } = useBranches();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [productId, setProductId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/products'),
      api.get('/categories'),
      api.get('/sales/staff-list'),
    ]).then(([pRes, cRes, sRes]) => {
      setProducts(pRes.data.products || []);
      setCategories(cRes.data.categories || []);
      setStaffList(sRes.data.staff || []);
    });
  }, []);

  useEffect(() => {
    let active = true;
    const params = { limit: 150 };
    if (selectedBranchId) params.branchId = selectedBranchId;
    if (search.trim()) params.search = search.trim();
    if (dateFrom) params.dateFrom = dateFrom;
    if (dateTo) params.dateTo = dateTo;
    if (productId) params.productId = productId;
    if (categoryId) params.categoryId = categoryId;
    if (staffId) params.staffId = staffId;

    api
      .get('/sales', { params })
      .then((res) => {
        if (active) setSales(res.data.sales || []);
      })
      .catch((err) => {
        console.error('Failed to load sales:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedBranchId, search, dateFrom, dateTo, productId, categoryId, staffId]);

  const openReceipt = async (saleId) => {
    try {
      const res = await api.get(`/sales/${saleId}`);
      setSelectedSale(res.data.sale);
    } catch (err) {
      alert(err.response?.data?.error || 'Could not load receipt');
    }
  };

  const handleExportSales = () => {
    const rows = sales.map((s) => ({
      Receipt: `#${s.receipt_number}`,
      Date: formatDateTime(s.created_at),
      Branch: s.branch_name,
      Customer: s.customer_name,
      Cashier: s.cashier_name,
      Payment_Method: s.payment_method,
      Units: s.total_units,
      Revenue_NGN: s.total_revenue,
      Cost_NGN: s.total_cost,
      Profit_NGN: s.total_profit,
      Margin_Pct: `${s.profit_margin}%`,
    }));
    exportRowsToExcel(rows, 'Sales History', `StockIQ-Sales-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Filter size={17} color="var(--accent)" />
              Sales Search & Multi-Criteria Filters
            </h3>
            <p className="card-subtitle">Filter transactions by date range, product, category, receipt #, or customer</p>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={handleExportSales}>
            <FileSpreadsheet size={15} /> Export Excel
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 34 }}
              placeholder="Receipt #, customer, SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <input
            type="date"
            className="input"
            title="From Date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <input
            type="date"
            className="input"
            title="To Date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
          <select className="select" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select className="select" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">All Staff</option>
            {staffList.map((st) => (
              <option key={st.id} value={st.id}>{st.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Date</th>
                <th>Branch</th>
                <th>Customer</th>
                <th>Cashier</th>
                <th>Payment</th>
                <th>Revenue</th>
                <th>Profit</th>
                <th>Margin</th>
                <th style={{ textAlign: 'right' }}>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => (
                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => openReceipt(s.id)}>
                  <td>
                    <span className="badge badge-accent mono">#{s.receipt_number}</span>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{formatDateTime(s.created_at)}</td>
                  <td style={{ fontSize: 12.5 }}>{s.branch_name}</td>
                  <td style={{ fontWeight: 600 }}>{s.customer_name}</td>
                  <td style={{ fontSize: 12.5 }}>{s.cashier_name || 'Staff'}</td>
                  <td>
                    <span className="badge badge-neutral">{s.payment_method}</span>
                  </td>
                  <td style={{ fontWeight: 700 }}>{formatNaira(s.total_revenue)}</td>
                  <td style={{ color: 'var(--success)', fontWeight: 700 }}>{formatNaira(s.total_profit)}</td>
                  <td>
                    <span className="badge badge-success">{s.profit_margin}%</span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openReceipt(s.id);
                      }}
                    >
                      <Receipt size={14} /> View / PDF
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && sales.length === 0 && (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    No sales match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedSale && (
        <ReceiptModal sale={selectedSale} onClose={() => setSelectedSale(null)} />
      )}
    </div>
  );
}
