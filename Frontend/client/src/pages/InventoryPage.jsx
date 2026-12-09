import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Barcode,
  Edit3,
  FileSpreadsheet,
  History,
  ImagePlus,
  Layers,
  Package,
  Plus,
  QrCode,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import api from '../api/client';
import { BarcodeLabelModal } from '../components/BarcodeBadge';
import { useAuth, useBranches, useNotifications } from '../context/hooks';
import { exportRowsToExcel } from '../utils/exportReports';
import { formatDateTime, formatNaira } from '../utils/format';

export function InventoryPage() {
  const { isAdmin } = useAuth();
  const { branches, selectedBranchId, refreshBranches } = useBranches();
  const { fetchNotifications } = useNotifications();

  const [tab, setTab] = useState('products'); // 'products' | 'categories' | 'movements'
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [movements, setMovements] = useState([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [healthFilter, setHealthFilter] = useState('all');

  const [barcodeProduct, setBarcodeProduct] = useState(null);
  const [productModal, setProductModal] = useState(null); // null | { mode: 'create'|'edit', product? }
  const [stockModal, setStockModal] = useState(null); // null | product
  const [categoryModal, setCategoryModal] = useState(null); // null | { mode: 'create'|'edit', category? }

  // Product Form State
  const [prodForm, setProdForm] = useState({
    product_code: '',
    barcode: '',
    name: '',
    category_id: '',
    cost_price: '',
    selling_price: '',
    reorder_level: 8,
    unit: 'pcs',
    supplier: '',
    description: '',
    initial_stock: {},
  });
  const [imageFile, setImageFile] = useState(null);
  const [savingProd, setSavingProd] = useState(false);

  // Stock Adjustment State
  const [adjBranchId, setAdjBranchId] = useState('');
  const [adjMode, setAdjMode] = useState('add');
  const [adjQty, setAdjQty] = useState(10);
  const [adjNote, setAdjNote] = useState('');

  // Category Form State
  const [catForm, setCatForm] = useState({ name: '', description: '', color: '#6366f1' });

  const loadAll = useCallback(async () => {
    try {
      const params = selectedBranchId ? { branchId: selectedBranchId } : {};
      const [pRes, cRes, mRes] = await Promise.all([
        api.get('/products', { params }),
        api.get('/categories'),
        api.get('/products/movements', { params }),
      ]);
      setProducts(pRes.data.products || []);
      setCategories(cRes.data.categories || []);
      setMovements(mRes.data.movements || []);
    } catch (err) {
      console.error('Failed to load inventory:', err);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    let active = true;
    const params = selectedBranchId ? { branchId: selectedBranchId } : {};
    Promise.all([
      api.get('/products', { params }),
      api.get('/categories'),
      api.get('/products/movements', { params }),
    ])
      .then(([pRes, cRes, mRes]) => {
        if (!active) return;
        setProducts(pRes.data.products || []);
        setCategories(cRes.data.categories || []);
        setMovements(mRes.data.movements || []);
      })
      .catch((err) => {
        console.error('Failed to load inventory:', err);
      });
    return () => {
      active = false;
    };
  }, [selectedBranchId]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (catFilter && String(p.category_id) !== String(catFilter)) return false;
      if (healthFilter === 'low' && p.branch_stock > p.reorder_level && (p.days_until_stockout ?? 99) > 10) {
        return false;
      }
      if (healthFilter === 'out' && p.branch_stock > 0) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.product_code.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.supplier || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, catFilter, healthFilter, search]);

  const openCreateProduct = () => {
    const initStock = {};
    branches.forEach((b) => {
      initStock[b.id] = 10;
    });
    setProdForm({
      product_code: '',
      barcode: '',
      name: '',
      category_id: categories[0]?.id ? String(categories[0].id) : '',
      cost_price: '',
      selling_price: '',
      reorder_level: 8,
      unit: 'pcs',
      supplier: '',
      description: '',
      initial_stock: initStock,
    });
    setImageFile(null);
    setProductModal({ mode: 'create' });
  };

  const openEditProduct = (p) => {
    setProdForm({
      product_code: p.product_code,
      barcode: p.barcode,
      name: p.name,
      category_id: p.category_id ? String(p.category_id) : '',
      cost_price: p.cost_price,
      selling_price: p.selling_price,
      reorder_level: p.reorder_level,
      unit: p.unit || 'pcs',
      supplier: p.supplier || '',
      description: p.description || '',
      initial_stock: {},
    });
    setImageFile(null);
    setProductModal({ mode: 'edit', product: p });
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setSavingProd(true);
    try {
      let savedProductId;
      if (productModal.mode === 'create') {
        const res = await api.post('/products', {
          ...prodForm,
          category_id: prodForm.category_id ? Number(prodForm.category_id) : null,
          cost_price: Number(prodForm.cost_price),
          selling_price: Number(prodForm.selling_price),
          reorder_level: Number(prodForm.reorder_level),
        });
        savedProductId = res.data.product.id;
      } else {
        const res = await api.put(`/products/${productModal.product.id}`, {
          ...prodForm,
          category_id: prodForm.category_id ? Number(prodForm.category_id) : null,
          cost_price: Number(prodForm.cost_price),
          selling_price: Number(prodForm.selling_price),
          reorder_level: Number(prodForm.reorder_level),
        });
        savedProductId = res.data.product.id;
      }

      if (imageFile && savedProductId) {
        const fd = new FormData();
        fd.append('image', imageFile);
        await api.post(`/products/${savedProductId}/image`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      setProductModal(null);
      await Promise.all([loadAll(), refreshBranches(), fetchNotifications()]);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save product');
    } finally {
      setSavingProd(false);
    }
  };

  const handleDeleteProduct = async (p) => {
    if (!window.confirm(`Delete or archive "${p.name}"?`)) return;
    try {
      await api.delete(`/products/${p.id}`);
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete product');
    }
  };

  const openStockAdjust = (p) => {
    setStockModal(p);
    setAdjBranchId(selectedBranchId || (branches[0]?.id ? String(branches[0].id) : ''));
    setAdjMode('add');
    setAdjQty(10);
    setAdjNote('');
  };

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/products/${stockModal.id}/adjust-stock`, {
        branch_id: Number(adjBranchId),
        mode: adjMode,
        quantity_change: Number(adjQty),
        note: adjNote,
      });
      setStockModal(null);
      await Promise.all([loadAll(), refreshBranches(), fetchNotifications()]);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to adjust stock');
    }
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    try {
      if (categoryModal.mode === 'create') {
        await api.post('/categories', catForm);
      } else {
        await api.put(`/categories/${categoryModal.category.id}`, catForm);
      }
      setCategoryModal(null);
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save category');
    }
  };

  const handleDeleteCategory = async (c) => {
    if (!window.confirm(`Delete category "${c.name}"? Products will become uncategorized.`)) return;
    try {
      await api.delete(`/categories/${c.id}`);
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete category');
    }
  };

  const handleExportInventory = () => {
    const rows = filteredProducts.map((p) => ({
      SKU: p.product_code,
      Barcode: p.barcode,
      Name: p.name,
      Category: p.category_name || 'General',
      Cost_Price_NGN: p.cost_price,
      Selling_Price_NGN: p.selling_price,
      Profit_Margin_Pct: `${p.margin_pct}%`,
      Total_Stock: p.total_stock,
      Selected_Branch_Stock: p.branch_stock,
      Estimated_RunOut_Days: p.days_until_stockout ?? 'N/A',
      Supplier: p.supplier,
    }));
    exportRowsToExcel(rows, 'Inventory', `StockIQ-Inventory-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Tabs & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn btn-sm ${tab === 'products' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('products')}
          >
            <Package size={15} /> Products ({products.length})
          </button>
          <button
            className={`btn btn-sm ${tab === 'categories' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('categories')}
          >
            <Layers size={15} /> Categories ({categories.length})
          </button>
          <button
            className={`btn btn-sm ${tab === 'movements' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('movements')}
          >
            <History size={15} /> Stock Audit Log
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/lookup" className="btn btn-secondary btn-sm">
            <QrCode size={15} /> QR Lookup
          </Link>
          <button className="btn btn-secondary btn-sm" onClick={handleExportInventory}>
            <FileSpreadsheet size={15} /> Export Excel
          </button>
          {isAdmin && tab === 'products' && (
            <button className="btn btn-primary btn-sm" onClick={openCreateProduct}>
              <Plus size={15} /> Add Product
            </button>
          )}
          {isAdmin && tab === 'categories' && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                setCatForm({ name: '', description: '', color: '#6366f1' });
                setCategoryModal({ mode: 'create' });
              }}
            >
              <Plus size={15} /> Add Category
            </button>
          )}
        </div>
      </div>

      {tab === 'products' && (
        <>
          <div className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={16} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Search by product name, SKU (LAP001), barcode, or supplier..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select filter-select-inline"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              className="select filter-select-inline"
              value={healthFilter}
              onChange={(e) => setHealthFilter(e.target.value)}
            >
              <option value="all">All Stock Levels</option>
              <option value="low">Predictive Low / Critical</option>
              <option value="out">Out of Stock Only</option>
            </select>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU / Barcode</th>
                    <th>Category</th>
                    <th>Cost / Price</th>
                    <th>Margin</th>
                    <th>Branch Stock</th>
                    <th>Run-Out Forecast</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const isOut = p.branch_stock === 0;
                    const isCritical =
                      isOut || (p.days_until_stockout !== null && p.days_until_stockout <= 4) || p.branch_stock <= p.reorder_level;

                    return (
                      <tr key={p.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {p.image_url ? (
                              <img
                                src={p.image_url}
                                alt={p.name}
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: 8,
                                  objectFit: 'cover',
                                  border: '1px solid var(--border-color)',
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: 40,
                                  height: 40,
                                  borderRadius: 8,
                                  background: 'var(--bg-surface-alt)',
                                  border: '1px solid var(--border-color)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                <Package size={18} />
                              </div>
                            )}
                            <div>
                              <div style={{ fontWeight: 700 }}>{p.name}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {p.supplier || 'Direct Supplier'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="mono" style={{ fontWeight: 700, fontSize: 12.5 }}>{p.product_code}</div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.barcode}</div>
                        </td>
                        <td>
                          <span className="badge badge-neutral">{p.category_name || 'General'}</span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{formatNaira(p.selling_price)}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            Cost: {formatNaira(p.cost_price)}
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-success">
                            +{p.margin_pct}%
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 800, fontSize: 14 }}>
                            {p.branch_stock} {p.unit}
                          </div>
                          {!selectedBranchId && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                              {(p.branch_stocks || [])
                                .map((bs) => `${bs.branch_name.split(' - ')[1] || bs.branch_code}: ${bs.quantity}`)
                                .join(' • ')}
                            </div>
                          )}
                        </td>
                        <td>
                          {isOut ? (
                            <span className="badge badge-danger">
                              <AlertTriangle size={12} /> Out of stock
                            </span>
                          ) : p.days_until_stockout !== null ? (
                            <div>
                              <span
                                className={`badge ${
                                  p.days_until_stockout <= 4
                                    ? 'badge-danger'
                                    : p.days_until_stockout <= 10
                                      ? 'badge-warning'
                                      : 'badge-info'
                                }`}
                              >
                                {p.days_until_stockout}d left
                              </span>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                Avg {p.avg_daily_sales}/day
                              </div>
                            </div>
                          ) : isCritical ? (
                            <span className="badge badge-warning">Below reorder ({p.reorder_level})</span>
                          ) : (
                            <span className="badge badge-success">Healthy</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                            <button
                              className="icon-btn"
                              style={{ width: 32, height: 32 }}
                              title="View Barcode & QR Label"
                              onClick={() => setBarcodeProduct(p)}
                            >
                              <Barcode size={15} />
                            </button>
                            <button
                              className="icon-btn"
                              style={{ width: 32, height: 32 }}
                              title="Restock / Adjust Stock"
                              onClick={() => openStockAdjust(p)}
                            >
                              <SlidersHorizontal size={15} />
                            </button>
                            {isAdmin && (
                              <>
                                <button
                                  className="icon-btn"
                                  style={{ width: 32, height: 32 }}
                                  title="Edit Product"
                                  onClick={() => openEditProduct(p)}
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  className="icon-btn"
                                  style={{ width: 32, height: 32, color: 'var(--danger)' }}
                                  title="Delete Product"
                                  onClick={() => handleDeleteProduct(p)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredProducts.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                        No products match your search criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'categories' && (
        <div className="grid-3">
          {categories.map((c) => (
            <div key={c.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 16 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 99, background: c.color }} />
                  {c.name}
                </span>
                {isAdmin && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={() => {
                        setCatForm({ name: c.name, description: c.description || '', color: c.color || '#6366f1' });
                        setCategoryModal({ mode: 'edit', category: c });
                      }}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      style={{ width: 30, height: 30, color: 'var(--danger)' }}
                      onClick={() => handleDeleteCategory(c)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                {c.description || 'No description'}
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border-color)', fontSize: 13 }}>
                <span><strong>{c.product_count}</strong> Products</span>
                <span><strong>{c.total_units}</strong> Units</span>
                <span style={{ fontWeight: 700 }}>{formatNaira(c.retail_value)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'movements' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Branch</th>
                  <th>Product</th>
                  <th>Type</th>
                  <th>Change</th>
                  <th>Before → After</th>
                  <th>Reference / Note</th>
                  <th>User</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontSize: 12.5 }}>{formatDateTime(m.created_at)}</td>
                    <td style={{ fontSize: 12.5 }}>{m.branch_name}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{m.product_name}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.product_code}</div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          m.quantity_change > 0
                            ? 'badge-success'
                            : m.type === 'sale'
                              ? 'badge-info'
                              : 'badge-warning'
                        }`}
                      >
                        {m.type.replace('_', ' ')}
                      </span>
                    </td>
                    <td
                      className="mono"
                      style={{
                        fontWeight: 800,
                        color: m.quantity_change >= 0 ? 'var(--success)' : 'var(--danger)',
                      }}
                    >
                      {m.quantity_change >= 0 ? `+${m.quantity_change}` : m.quantity_change}
                    </td>
                    <td className="mono" style={{ fontSize: 12.5 }}>
                      {m.previous_qty} → <strong>{m.new_qty}</strong>
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      <span className="mono" style={{ fontWeight: 600 }}>{m.reference}</span>
                      {m.note ? ` — ${m.note}` : ''}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{m.user_name || 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Barcode & QR Modal */}
      {barcodeProduct && (
        <BarcodeLabelModal product={barcodeProduct} onClose={() => setBarcodeProduct(null)} />
      )}

      {/* Create / Edit Product Modal */}
      {productModal && (
        <div className="modal-backdrop" onClick={() => setProductModal(null)}>
          <div className="modal-box" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {productModal.mode === 'create' ? 'Add New Product' : `Edit ${productModal.product.name}`}
              </h3>
              <button className="icon-btn" onClick={() => setProductModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2">
                <div>
                  <label className="field-label">Product Name *</label>
                  <input
                    className="input"
                    required
                    value={prodForm.name}
                    onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Category</label>
                  <select
                    className="select"
                    value={prodForm.category_id}
                    onChange={(e) => setProdForm({ ...prodForm, category_id: e.target.value })}
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label">SKU / Product ID (Auto if blank)</label>
                  <input
                    className="input mono"
                    placeholder="e.g. LAP004"
                    disabled={productModal.mode === 'edit'}
                    value={prodForm.product_code}
                    onChange={(e) => setProdForm({ ...prodForm, product_code: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Barcode (Auto-generated if blank)</label>
                  <input
                    className="input mono"
                    placeholder="Auto Code128"
                    value={prodForm.barcode}
                    onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div>
                  <label className="field-label">Cost Price (₦) *</label>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    required
                    value={prodForm.cost_price}
                    onChange={(e) => setProdForm({ ...prodForm, cost_price: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Selling Price (₦) *</label>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    required
                    value={prodForm.selling_price}
                    onChange={(e) => setProdForm({ ...prodForm, selling_price: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Reorder Threshold</label>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    value={prodForm.reorder_level}
                    onChange={(e) => setProdForm({ ...prodForm, reorder_level: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label">Supplier</label>
                  <input
                    className="input"
                    value={prodForm.supplier}
                    onChange={(e) => setProdForm({ ...prodForm, supplier: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Product Image (Multer Upload)</label>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px dashed var(--border-strong)',
                      background: 'var(--bg-surface-alt)',
                      cursor: 'pointer',
                      fontSize: 13,
                    }}
                  >
                    <ImagePlus size={16} color="var(--accent)" />
                    <span>{imageFile ? imageFile.name : 'Choose image (PNG/JPG)...'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="field-label">Description</label>
                <input
                  className="input"
                  value={prodForm.description}
                  onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
                />
              </div>

              {productModal.mode === 'create' && (
                <div>
                  <label className="field-label">Initial Stock by Branch</label>
                  <div className="grid-3">
                    {branches.map((b) => (
                      <div key={b.id}>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                          {b.name}
                        </div>
                        <input
                          type="number"
                          min="0"
                          className="input"
                          value={prodForm.initial_stock[b.id] ?? 0}
                          onChange={(e) =>
                            setProdForm({
                              ...prodForm,
                              initial_stock: { ...prodForm.initial_stock, [b.id]: e.target.value },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setProductModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingProd}>
                  {savingProd ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockModal && (
        <div className="modal-backdrop" onClick={() => setStockModal(null)}>
          <div className="modal-box" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Adjust / Restock Inventory</h3>
                <p className="card-subtitle">{stockModal.name} ({stockModal.product_code})</p>
              </div>
              <button className="icon-btn" onClick={() => setStockModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAdjustStock} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">Store Branch</label>
                <select className="select" value={adjBranchId} onChange={(e) => setAdjBranchId(e.target.value)}>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">Adjustment Mode</label>
                  <select className="select" value={adjMode} onChange={(e) => setAdjMode(e.target.value)}>
                    <option value="add">Add / Subtract (+/-)</option>
                    <option value="set">Set Exact Count</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Quantity</label>
                  <input
                    type="number"
                    className="input"
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div>
                <label className="field-label">Audit Note</label>
                <input
                  className="input"
                  placeholder="e.g. Supplier restock delivery"
                  value={adjNote}
                  onChange={(e) => setAdjNote(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setStockModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {categoryModal && (
        <div className="modal-backdrop" onClick={() => setCategoryModal(null)}>
          <div className="modal-box" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                {categoryModal.mode === 'create' ? 'New Category' : 'Edit Category'}
              </h3>
              <button className="icon-btn" onClick={() => setCategoryModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">Category Name *</label>
                <input
                  className="input"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Description</label>
                <input
                  className="input"
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Tag Color</label>
                <input
                  type="color"
                  value={catForm.color}
                  onChange={(e) => setCatForm({ ...catForm, color: e.target.value })}
                  style={{ width: 64, height: 36, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCategoryModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">Save Category</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
