import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useAuth, useTheme } from '../context/hooks';

export function LoginPage({ portal = 'staff' }) {
  const isAdminPortal = portal === 'admin';
  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login' || isAdminPortal) {
        await login(email, password, isAdminPortal);
      } else {
        await register({ name, email, password });
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (demoEmail, demoPassword) => {
    setError('');
    setSubmitting(true);
    try {
      await login(demoEmail, demoPassword, false);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Demo login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-shell">
      {/* Left Hero Panel */}
      <div className="login-hero">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-icon">
              <img src="/app-logo.jpg" alt="StockIQ Logo" className="brand-logo-img" />
            </div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>StockIQ</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                Smart Inventory & Business Analytics Platform
              </div>
            </div>
          </div>

          <h2 className="login-hero-title">
            Intelligent inventory, real-time profit, and predictive forecasting for modern SMEs.
          </h2>
          <p style={{ color: '#cbd5e1', fontSize: 15, lineHeight: 1.65, maxWidth: 480 }}>
            Built for multi-branch retail operations across Lagos, Enugu, and Abuja — featuring
            predictive stockout alerts, Code128 barcode scanning, PDF receipts, and executive analytics.
          </p>

          <div className="login-hero-features">
            {[
              ['Predictive Stockouts', 'Days-until-empty velocity engine'],
              ['Profit & Margin', 'Revenue, Cost, Profit & Margin %'],
              ['Multi-Branch Sync', 'Lagos, Enugu & Abuja warehouses'],
              ['Instant PDF Receipts', 'Auto stock update + barcode labels'],
            ].map(([title, desc]) => (
              <div
                key={title}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{title}</div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 32 }}>
          {isAdminPortal
            ? 'Restricted Administrator Gateway'
            : 'StockIQ Store Operations Portal'}
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="login-form-wrap">
        <button
          onClick={toggleTheme}
          className="btn btn-secondary btn-sm"
          style={{ position: 'absolute', top: 14, right: 14 }}
        >
          {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
        </button>

        <div className="card login-card">
          <div className="login-mobile-brand">
            <div className="brand-icon" style={{ width: 36, height: 36 }}>
              <img src="/app-logo.jpg" alt="StockIQ Logo" className="brand-logo-img" />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.1 }}>StockIQ</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Inventory &amp; Sales Intelligence
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 22 }}>
            {isAdminPortal && (
              <span className="badge badge-accent" style={{ marginBottom: 10 }}>
                <ShieldCheck size={13} />
                Admin Gateway
              </span>
            )}
            <h3 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
              {isAdminPortal
                ? 'Administrator Sign In'
                : mode === 'login'
                  ? 'Welcome back'
                  : 'Create Staff Account'}
            </h3>
            <p className="card-subtitle" style={{ marginTop: 6 }}>
              {isAdminPortal
                ? 'Authorized administrator access only'
                : mode === 'login'
                  ? 'Sign in to access your store operations workspace'
                  : 'Register a new staff account assigned to your store'}
            </p>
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
                marginBottom: 16,
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode === 'register' && (
              <div>
                <label className="field-label">Full Name</label>
                <div style={{ position: 'relative' }}>
                  <User
                    size={16}
                    style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 36 }}
                    placeholder="e.g. Chinedu Okafor"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="field-label">Email Address</label>
              <div style={{ position: 'relative' }}>
                <Mail
                  size={16}
                  style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }}
                />
                <input
                  type="email"
                  className="input"
                  style={{ paddingLeft: 36 }}
                  placeholder={isAdminPortal ? 'Enter admin email' : 'staff@stockiq.ng'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="field-label">Password</label>
              <div style={{ position: 'relative' }}>
                <Lock
                  size={16}
                  style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }}
                />
                <input
                  type="password"
                  className="input"
                  style={{ paddingLeft: 36 }}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button className="btn btn-primary" type="submit" disabled={submitting} style={{ marginTop: 6 }}>
              {submitting
                ? 'Signing in...'
                : isAdminPortal || mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              <ArrowRight size={16} />
            </button>
          </form>

          {!isAdminPortal && (
            <>
              <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10 }}>
                  QUICK STAFF DEMO
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => quickLogin('staff@stockiq.ng', 'staff123')}
                >
                  <User size={15} color="var(--info)" />
                  Staff Demo (Lagos)
                </button>
              </div>

              <div style={{ textAlign: 'center', marginTop: 18, fontSize: 13, color: 'var(--text-muted)' }}>
                {mode === 'login' ? (
                  <>
                    New staff member?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent)',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent)',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
