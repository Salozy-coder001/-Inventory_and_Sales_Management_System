import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CheckCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  QrCode,
  Receipt,
  ShoppingCart,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth, useBranches, useNotifications, useTheme } from '../context/hooks';
import { formatDateTime } from '../utils/format';

const PAGE_TITLES = {
  '/': 'Executive Dashboard & Analytics',
  '/pos': 'Record Sale (POS)',
  '/inventory': 'Products, Categories & Barcodes',
  '/lookup': 'QR & Barcode Product Lookup',
  '/branches': 'Multi-Branch Management',
  '/sales': 'Sales & Receipts History',
  '/notifications': 'Notification Center',
  '/iq-staff-console': 'Staff & Access Control',
};

export function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { branches, selectedBranchId, setSelectedBranchId } = useBranches();
  const { notifications, unreadCount, markAsRead, markAllRead } = useNotifications();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();

  const currentTitle = PAGE_TITLES[location.pathname] || 'StockIQ Platform';

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <img src="/app-logo.jpg" alt="StockIQ Logo" className="brand-logo-img" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 16, color: '#fff', letterSpacing: '-0.02em' }}>
              StockIQ
            </div>
            <div style={{ fontSize: 11.5, color: '#94a3b8' }}>Smart SME Analytics</div>
          </div>
          <button
            className="icon-btn mobile-menu-btn"
            onClick={() => setSidebarOpen(false)}
            style={{ background: 'transparent', borderColor: 'rgba(255,255,255,0.12)', color: '#fff' }}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" onClick={() => setSidebarOpen(false)}>
          <div className="nav-section-label">Intelligence</div>
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <LayoutDashboard size={18} />
              Executive Dashboard
            </span>
          </NavLink>

          <div className="nav-section-label">Operations</div>
          <NavLink to="/pos" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <ShoppingCart size={18} />
              Record Sale (POS)
            </span>
          </NavLink>
          <NavLink to="/inventory" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <Package size={18} />
              Products & Inventory
            </span>
          </NavLink>
          <NavLink to="/lookup" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <QrCode size={18} />
              QR / Barcode Lookup
            </span>
          </NavLink>
          <NavLink to="/branches" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <Building2 size={18} />
              Multi-Branch Stores
            </span>
          </NavLink>
          <NavLink to="/sales" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <Receipt size={18} />
              Sales & Receipts
            </span>
          </NavLink>

          <div className="nav-section-label">Alerts & Admin</div>
          <NavLink to="/notifications" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-link-left">
              <Bell size={18} />
              Notifications
            </span>
            {unreadCount > 0 && <span className="nav-badge">{unreadCount}</span>}
          </NavLink>
          {isAdmin && (
            <NavLink to="/iq-staff-console" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span className="nav-link-left">
                <Users size={18} />
                Staff & Roles
              </span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.05)',
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: user?.avatar_color || '#6366f1',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: 14,
                flexShrink: 0,
              }}
            >
              {(user?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 600,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user?.name}
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                {user?.role} {user?.branch_name ? `• ${user.branch_name.split(' - ')[1] || user.branch_name}` : ''}
              </div>
            </div>
            <button
              onClick={logout}
              title="Sign Out"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                padding: 4,
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-btn mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div>
              <h1 className="topbar-title">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="topbar-right">
            <div className="branch-filter-wrap">
              <Building2 size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              <select
                className="select branch-filter-select"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                aria-label="Filter by Branch"
              >
                <option value="">All Branches ({branches.length})</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              className="icon-btn"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>

            <div style={{ position: 'relative' }}>
              <button
                className="icon-btn"
                onClick={() => setNotifOpen((o) => !o)}
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -5,
                      right: -5,
                      background: '#ef4444',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      minWidth: 18,
                      height: 18,
                      borderRadius: 999,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                      border: '2px solid var(--bg-surface)',
                    }}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="notif-popover">
                  <div
                    style={{
                      padding: '13px 16px',
                      borderBottom: '1px solid var(--border-color)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <strong style={{ fontSize: 14 }}>Notification Center</strong>
                    {unreadCount > 0 && (
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={markAllRead}
                        style={{ padding: '4px 9px', fontSize: 11.5 }}
                      >
                        <CheckCheck size={13} /> Mark all read
                      </button>
                    )}
                  </div>
                  <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                    {notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          if (!n.is_read) markAsRead(n.id);
                        }}
                        style={{
                          padding: '12px 16px',
                          borderBottom: '1px solid var(--border-color)',
                          background: n.is_read ? 'transparent' : 'var(--accent-soft)',
                          cursor: 'pointer',
                          display: 'flex',
                          gap: 10,
                        }}
                      >
                        <div style={{ marginTop: 2 }}>
                          {n.type === 'best_seller' ? (
                            <BarChart3 size={16} color="var(--success)" />
                          ) : (
                            <AlertTriangle
                              size={16}
                              color={n.severity === 'critical' ? 'var(--danger)' : 'var(--warning)'}
                            />
                          )}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700 }}>{n.title}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {n.message}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                            {formatDateTime(n.created_at)}
                          </div>
                        </div>
                      </div>
                    ))}
                    {notifications.length === 0 && (
                      <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                        All caught up — no notifications.
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      padding: '10px 16px',
                      textAlign: 'center',
                      borderTop: '1px solid var(--border-color)',
                    }}
                  >
                    <NavLink
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      style={{ color: 'var(--accent)', fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}
                    >
                      Open Full Notification Center →
                    </NavLink>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
