import { useEffect, useState } from 'react';
import { ArrowRightLeft, Building2, MapPin, Phone, Plus, UserCheck, X } from 'lucide-react';
import api from '../api/client';
import { useAuth, useBranches } from '../context/hooks';
import { formatNaira } from '../utils/format';

export function BranchesPage() {
  const { isAdmin } = useAuth();
  const { branches, refreshBranches } = useBranches();
  const [products, setProducts] = useState([]);
  const [transferForm, setTransferForm] = useState({
    from_branch_id: '',
    to_branch_id: '',
    product_id: '',
    quantity: 1,
    note: '',
  });
  const [transferMsg, setTransferMsg] = useState('');
  const [transferErr, setTransferErr] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [branchForm, setBranchForm] = useState({
    code: '',
    name: '',
    city: '',
    address: '',
    phone: '',
    manager_name: '',
  });

  useEffect(() => {
    let active = true;
    api.get('/products').then((res) => {
      if (active) setProducts(res.data.products || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const effectiveFromBranchId =
    transferForm.from_branch_id || (branches[0]?.id ? String(branches[0].id) : '');
  const effectiveToBranchId =
    transferForm.to_branch_id ||
    (branches[1]?.id ? String(branches[1].id) : branches[0]?.id ? String(branches[0].id) : '');
  const effectiveProductId =
    transferForm.product_id || (products[0]?.id ? String(products[0].id) : '');

  const handleTransfer = async (e) => {
    e.preventDefault();
    setTransferMsg('');
    setTransferErr('');
    try {
      const res = await api.post('/branches/transfer', {
        ...transferForm,
        from_branch_id: Number(effectiveFromBranchId),
        to_branch_id: Number(effectiveToBranchId),
        product_id: Number(effectiveProductId),
        quantity: Number(transferForm.quantity),
      });
      setTransferMsg(res.data.message);
      await refreshBranches();
      const prodRes = await api.get('/products');
      setProducts(prodRes.data.products || []);
    } catch (err) {
      setTransferErr(err.response?.data?.error || 'Stock transfer failed');
    }
  };

  const handleAddBranch = async (e) => {
    e.preventDefault();
    try {
      await api.post('/branches', branchForm);
      setShowAddModal(false);
      setBranchForm({ code: '', name: '', city: '', address: '', phone: '', manager_name: '' });
      await refreshBranches();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to add branch');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Multi-Branch Store Network</h2>
          <p className="card-subtitle">Monitor stock value, sales performance, and inter-branch transfers</p>
        </div>
        {isAdmin && (
          <button className="btn btn-primary btn-sm" onClick={() => setShowAddModal(true)}>
            <Plus size={16} /> Add New Branch
          </button>
        )}
      </div>

      {/* Store Cards */}
      <div className="grid-3">
        {branches.map((b) => (
          <div key={b.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="badge badge-accent mono">{b.code}</span>
                <h3 style={{ margin: '8px 0 2px', fontSize: 17, fontWeight: 800 }}>{b.name}</h3>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={13} /> {b.address || b.city}
                </div>
              </div>
              {b.low_stock_count > 0 && (
                <span className="badge badge-warning">{b.low_stock_count} low alerts</span>
              )}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                padding: 12,
                borderRadius: 10,
                background: 'var(--bg-surface-alt)',
                border: '1px solid var(--border-color)',
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Stock on Hand</div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{b.total_units} Units</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Retail Stock Value</div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{formatNaira(b.retail_value)}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>30d Revenue</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent)' }}>
                  {formatNaira(b.revenue_30d)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>30d Net Profit</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--success)' }}>
                  {formatNaira(b.profit_30d)}
                </div>
              </div>
            </div>

            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <UserCheck size={14} color="var(--text-muted)" /> {b.manager_name || 'Unassigned'}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Phone size={14} color="var(--text-muted)" /> {b.phone || '—'}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Inter-Branch Stock Transfer */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <ArrowRightLeft size={17} color="var(--accent)" />
              Inter-Branch Stock Transfer
            </h3>
            <p className="card-subtitle">Move inventory safely between Lagos, Enugu, and Abuja locations with audit logging</p>
          </div>
        </div>

        {transferMsg && (
          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--success-soft)', color: 'var(--success)', fontWeight: 600, fontSize: 13, marginBottom: 14 }}>
            {transferMsg}
          </div>
        )}
        {transferErr && (
          <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger)', fontWeight: 600, fontSize: 13, marginBottom: 14 }}>
            {transferErr}
          </div>
        )}

        <form onSubmit={handleTransfer} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'end' }}>
          <div>
            <label className="field-label">From Store</label>
            <select
              className="select"
              value={effectiveFromBranchId}
              onChange={(e) => setTransferForm({ ...transferForm, from_branch_id: e.target.value })}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">To Store</label>
            <select
              className="select"
              value={effectiveToBranchId}
              onChange={(e) => setTransferForm({ ...transferForm, to_branch_id: e.target.value })}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Product</label>
            <select
              className="select"
              value={effectiveProductId}
              onChange={(e) => setTransferForm({ ...transferForm, product_id: e.target.value })}
            >
              {products.map((p) => {
                const srcStock =
                  p.branch_stocks?.find((bs) => String(bs.branch_id) === String(effectiveFromBranchId))
                    ?.quantity ?? 0;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} ({srcStock} avail)
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="field-label">Quantity</label>
            <input
              type="number"
              min="1"
              className="input"
              value={transferForm.quantity}
              onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="field-label">Transfer Note</label>
            <input
              className="input"
              placeholder="Optional reason"
              value={transferForm.note}
              onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-primary">
            <Building2 size={16} /> Transfer Stock
          </button>
        </form>
      </div>

      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add New Store Branch</h3>
              <button className="icon-btn" onClick={() => setShowAddModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddBranch} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2">
                <div>
                  <label className="field-label">Branch Name</label>
                  <input
                    className="input"
                    placeholder="Store D - Port Harcourt"
                    value={branchForm.name}
                    onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="field-label">City</label>
                  <input
                    className="input"
                    placeholder="Port Harcourt"
                    value={branchForm.city}
                    onChange={(e) => setBranchForm({ ...branchForm, city: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">Store Code (Optional)</label>
                  <input
                    className="input mono"
                    placeholder="STR-PHC"
                    value={branchForm.code}
                    onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Manager Name</label>
                  <input
                    className="input"
                    placeholder="Branch Manager"
                    value={branchForm.manager_name}
                    onChange={(e) => setBranchForm({ ...branchForm, manager_name: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="field-label">Address</label>
                <input
                  className="input"
                  placeholder="Street address"
                  value={branchForm.address}
                  onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Phone</label>
                <input
                  className="input"
                  placeholder="+234 ..."
                  value={branchForm.phone}
                  onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Create Branch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
