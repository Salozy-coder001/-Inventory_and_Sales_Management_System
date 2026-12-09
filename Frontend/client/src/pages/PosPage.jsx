import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Building2,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import api from '../api/client';
import { ReceiptModal } from '../components/ReceiptModal';
import { useBranches, useNotifications } from '../context/hooks';
import { formatNaira } from '../utils/format';

export function PosPage() {
  const { selectedBranchId } = useBranches();
  return <PosPageInner key={selectedBranchId || 'default'} selectedBranchId={selectedBranchId} />;
}

function PosPageInner({ selectedBranchId }) {
  const { branches, refreshBranches } = useBranches();
  const { fetchNotifications } = useNotifications();

  const [manualBranchId, setManualBranchId] = useState(
    selectedBranchId ? String(selectedBranchId) : ''
  );
  const posBranchId = manualBranchId || (branches[0]?.id ? String(branches[0].id) : '');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('POS');
  const [discount, setDiscount] = useState(0);
  const [includeVat, setIncludeVat] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completedSale, setCompletedSale] = useState(null);

  const loadPosData = useCallback(async () => {
    if (!posBranchId) return;
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get('/products', { params: { branchId: posBranchId } }),
        api.get('/categories'),
      ]);
      setProducts(prodRes.data.products || []);
      setCategories(catRes.data.categories || []);
    } catch (err) {
      console.error('Failed to load POS catalog:', err);
    }
  }, [posBranchId]);

  useEffect(() => {
    if (!posBranchId) return;
    let active = true;
    Promise.all([
      api.get('/products', { params: { branchId: posBranchId } }),
      api.get('/categories'),
    ])
      .then(([prodRes, catRes]) => {
        if (!active) return;
        setProducts(prodRes.data.products || []);
        setCategories(catRes.data.categories || []);
      })
      .catch((err) => {
        console.error('Failed to load POS catalog:', err);
      });
    return () => {
      active = false;
    };
  }, [posBranchId]);

  // Clear cart when switching branches so stock matches selected store
  const handleBranchChange = (newId) => {
    setManualBranchId(newId);
    setCart([]);
    setError('');
  };

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter && String(p.category_id) !== String(categoryFilter)) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.product_code.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, categoryFilter, search]);

  const addToCart = (product) => {
    setError('');
    const avail = product.branch_stock ?? 0;
    if (avail <= 0) {
      setError(`${product.name} is out of stock at this branch.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > avail) {
          setError(`Only ${avail} units of ${product.name} available at this branch.`);
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId, delta) => {
    setError('');
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (nextQty > item.product.branch_stock) {
            setError(`Max available stock is ${item.product.branch_stock} units.`);
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter(Boolean)
    );
  };

  const handleBarcodeLookup = async (e) => {
    e.preventDefault();
    if (!barcodeInput.trim() || !posBranchId) return;
    setError('');
    try {
      const res = await api.get(`/products/lookup/${encodeURIComponent(barcodeInput.trim())}`, {
        params: { branchId: posBranchId },
      });
      const found = products.find((p) => p.id === res.data.product.id) || {
        ...res.data.product,
        branch_stock: res.data.product.available_stock,
      };
      addToCart(found);
      setBarcodeInput('');
    } catch (err) {
      setError(err.response?.data?.error || 'Barcode not recognized');
    }
  };

  const subtotal = cart.reduce((acc, item) => acc + item.product.selling_price * item.quantity, 0);
  const totalCost = cart.reduce((acc, item) => acc + item.product.cost_price * item.quantity, 0);
  const cleanDiscount = Math.max(0, Math.min(subtotal, Number(discount) || 0));
  const netRevenue = Math.max(0, subtotal - cleanDiscount);
  const vatAmount = includeVat ? Math.round(netRevenue * 0.075) : 0;
  const grandTotal = netRevenue + vatAmount;
  const estimatedProfit = netRevenue - totalCost;

  const handleCompleteSale = async () => {
    if (cart.length === 0) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/sales', {
        branch_id: Number(posBranchId),
        items: cart.map((c) => ({
          product_id: c.product.id,
          quantity: c.quantity,
        })),
        customer_name: customerName.trim() || 'Walk-in Customer',
        customer_phone: customerPhone.trim(),
        payment_method: paymentMethod,
        discount: cleanDiscount,
        tax_rate: includeVat ? 7.5 : 0,
      });

      setCompletedSale(res.data.sale);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscount(0);
      await Promise.all([loadPosData(), refreshBranches(), fetchNotifications()]);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to complete sale');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid-12" style={{ alignItems: 'start' }}>
      {/* Left: Catalog & Barcode Scanner */}
      <div className="col-span-7" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '1 1 200px' }}>
              <label className="field-label">Selling Branch</label>
              <div style={{ position: 'relative' }}>
                <Building2
                  size={16}
                  style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                />
                <select
                  className="select"
                  style={{ paddingLeft: 34, fontWeight: 600 }}
                  value={posBranchId}
                  onChange={(e) => handleBranchChange(e.target.value)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <form onSubmit={handleBarcodeLookup} style={{ flex: '1.4 1 240px' }}>
              <label className="field-label">Scan Barcode / SKU Lookup</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Barcode
                    size={16}
                    style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input mono"
                    style={{ paddingLeft: 34 }}
                    placeholder="e.g. LAP001 or SIQ-LAP001"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-sm">
                  Add
                </button>
              </div>
            </form>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: 11, top: 11, color: 'var(--text-muted)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Search products by name or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select filter-select-inline"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Product Selection Grid */}
        <div className="pos-product-grid">
          {filteredProducts.map((product) => {
            const outOfStock = product.branch_stock <= 0;
            const lowStock = product.branch_stock > 0 && product.branch_stock <= product.reorder_level;
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => addToCart(product)}
                disabled={outOfStock}
                className="card"
                style={{
                  textAlign: 'left',
                  padding: 14,
                  cursor: outOfStock ? 'not-allowed' : 'pointer',
                  opacity: outOfStock ? 0.55 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  transition: 'border-color 0.15s ease, transform 0.12s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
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
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Package size={18} />
                    </div>
                  )}

                  <span
                    className={`badge ${
                      outOfStock ? 'badge-danger' : lowStock ? 'badge-warning' : 'badge-success'
                    }`}
                  >
                    {outOfStock ? 'Out (0)' : `${product.branch_stock} left`}
                  </span>
                </div>

                <div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {product.product_code}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>{product.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {product.category_name || 'General'}
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: 8,
                    borderTop: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <strong style={{ fontSize: 15, color: 'var(--accent)' }}>
                    {formatNaira(product.selling_price)}
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--success)', fontWeight: 600 }}>
                    +{product.margin_pct}%
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Checkout Cart */}
      <div className="card col-span-5 pos-cart-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <ShoppingCart size={18} color="var(--accent)" />
              Current Sale Order
            </h3>
            <p className="card-subtitle">Stock automatically deducts upon checkout</p>
          </div>
          {cart.length > 0 && (
            <button className="btn btn-secondary btn-sm" onClick={() => setCart([])}>
              Clear
            </button>
          )}
        </div>

        {error && (
          <div
            style={{
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              padding: '10px 12px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        {cart.length === 0 ? (
          <div
            style={{
              padding: '32px 16px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              border: '1px dashed var(--border-color)',
              borderRadius: 12,
              fontSize: 13.5,
            }}
          >
            Click any product or scan a barcode (`LAP001`) to add items to the sale.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 290, overflowY: 'auto' }}>
            {cart.map(({ product, quantity }) => (
              <div
                key={product.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{product.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {formatNaira(product.selling_price)} • Stock: {product.branch_stock} →{' '}
                    <strong>{product.branch_stock - quantity}</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={() => updateCartQty(product.id, -1)}
                  >
                    <Minus size={13} />
                  </button>
                  <strong style={{ minWidth: 22, textAlign: 'center', fontSize: 13.5 }}>{quantity}</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={() => updateCartQty(product.id, 1)}
                  >
                    <Plus size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 28, height: 28, color: 'var(--danger)' }}
                    onClick={() => updateCartQty(product.id, -quantity)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pos-checkout-grid">
          <div>
            <label className="field-label">Customer Name</label>
            <input
              className="input"
              placeholder="Walk-in Customer"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Customer Phone</label>
            <input
              className="input"
              placeholder="+234 ..."
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Payment Method</label>
            <select
              className="select"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="POS">POS Terminal</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Cash">Cash</option>
              <option value="Card">Debit / Credit Card</option>
            </select>
          </div>
          <div>
            <label className="field-label">Discount (₦)</label>
            <input
              type="number"
              min="0"
              className="input"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </div>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 12,
            fontSize: 13,
            color: 'var(--text-secondary)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={includeVat}
            onChange={(e) => setIncludeVat(e.target.checked)}
          />
          Apply 7.5% VAT
        </label>

        <div
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 13.5,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
            <span>Subtotal</span>
            <span>{formatNaira(subtotal)}</span>
          </div>
          {cleanDiscount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
              <span>Discount</span>
              <span>-{formatNaira(cleanDiscount)}</span>
            </div>
          )}
          {includeVat && (
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
              <span>VAT (7.5%)</span>
              <span>{formatNaira(vatAmount)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)', fontSize: 12.5 }}>
            <span>Estimated Net Profit</span>
            <strong>{formatNaira(estimatedProfit)}</strong>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 20,
              fontWeight: 800,
              paddingTop: 8,
              borderTop: '1px solid var(--border-color)',
            }}
          >
            <span>Total</span>
            <span style={{ color: 'var(--accent)' }}>{formatNaira(grandTotal)}</span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={cart.length === 0 || submitting}
          onClick={handleCompleteSale}
          style={{ width: '100%', marginTop: 16, padding: '12px 16px', fontSize: 15 }}
        >
          <CheckCircle2 size={18} />
          {submitting ? 'Processing Sale...' : 'Complete Sale & Generate Receipt'}
        </button>
      </div>

      {completedSale && (
        <ReceiptModal
          sale={completedSale}
          justCompleted={true}
          onClose={() => setCompletedSale(null)}
        />
      )}
    </div>
  );
}
