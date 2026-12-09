import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Package, QrCode, Search } from 'lucide-react';
import api from '../api/client';
import { BarcodeSvg, QrCodeCanvas } from '../components/BarcodeBadge';
import { formatNaira } from '../utils/format';

export function LookupPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCode = searchParams.get('code') || 'LAP001';
  const [codeInput, setCodeInput] = useState(initialCode);
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const performLookup = async (codeToFind) => {
    if (!codeToFind || !codeToFind.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/products/lookup/${encodeURIComponent(codeToFind.trim())}`);
      setProduct(res.data.product);
    } catch (err) {
      setProduct(null);
      setError(err.response?.data?.error || 'Product not found');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!initialCode || !initialCode.trim()) return;
    let active = true;
    api
      .get(`/products/lookup/${encodeURIComponent(initialCode.trim())}`)
      .then((res) => {
        if (!active) return;
        setProduct(res.data.product);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setProduct(null);
        setError(err.response?.data?.error || 'Product not found');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialCode]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSearchParams({ code: codeInput.trim() });
    performLookup(codeInput);
  };

  const margin =
    product && product.selling_price > 0
      ? (((product.selling_price - product.cost_price) / product.selling_price) * 100).toFixed(1)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <QrCode size={18} color="var(--accent)" />
              QR & Barcode Product Lookup
            </h3>
            <p className="card-subtitle">
              Scan or enter any SKU (`LAP001`, `KEY002`) or Barcode (`SIQ-LAP001`) to inspect multi-branch stock & pricing
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="lookup-form">
          <div style={{ position: 'relative', flex: '1 1 200px' }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }} />
            <input
              className="input mono"
              style={{ paddingLeft: 36 }}
              placeholder="Enter SKU or Barcode..."
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? 'Looking up...' : 'Lookup Product'}
          </button>
        </form>

        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {['LAP001', 'KEY002', 'PHN001', 'NET002'].map((sample) => (
            <button
              key={sample}
              type="button"
              className="btn btn-secondary btn-sm mono"
              onClick={() => {
                setCodeInput(sample);
                setSearchParams({ code: sample });
                performLookup(sample);
              }}
            >
              Try {sample}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="card" style={{ color: 'var(--danger)', fontWeight: 600 }}>
          {error}
        </div>
      )}

      {product && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 18, flex: '1 1 320px' }}>
              {product.image_url ? (
                <img
                  src={product.image_url}
                  alt={product.name}
                  style={{ width: 96, height: 96, borderRadius: 12, objectFit: 'cover', border: '1px solid var(--border-color)' }}
                />
              ) : (
                <div
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: 12,
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Package size={36} />
                </div>
              )}

              <div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="badge badge-accent mono">{product.product_code}</span>
                  <span className="badge badge-neutral">{product.category_name || 'General'}</span>
                </div>
                <h2 style={{ margin: '8px 0 6px', fontSize: 22, fontWeight: 800 }}>{product.name}</h2>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
                  {product.description || 'No description provided.'}
                </p>

                <div style={{ display: 'flex', gap: 20, marginTop: 14, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Selling Price</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent)' }}>
                      {formatNaira(product.selling_price)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Cost Price</div>
                    <div style={{ fontSize: 18, fontWeight: 700 }}>{formatNaira(product.cost_price)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Profit / Margin</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--success)' }}>
                      {formatNaira(product.selling_price - product.cost_price)} ({margin}%)
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Total Network Stock</div>
                    <div style={{ fontSize: 18, fontWeight: 800 }}>{product.total_stock} {product.unit}</div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <BarcodeSvg value={product.barcode || product.product_code} height={54} width={1.7} />
              <QrCodeCanvas value={product.product_code} size={92} />
            </div>
          </div>

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border-color)' }}>
            <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 700 }}>
              Branch Stock Availability
            </h4>
            <div className="grid-3">
              {(product.branch_stocks || []).map((bs) => (
                <div
                  key={bs.branch_id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'var(--bg-surface-alt)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      <Building2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      {bs.branch_name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{bs.city}</div>
                  </div>
                  <span
                    className={`badge ${
                      bs.quantity === 0
                        ? 'badge-danger'
                        : bs.quantity <= product.reorder_level
                          ? 'badge-warning'
                          : 'badge-success'
                    }`}
                  >
                    {bs.quantity} {product.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
