import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  CheckCheck,
  RefreshCw,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { useNotifications } from '../context/hooks';
import { formatDateTime } from '../utils/format';

export function NotificationsPage() {
  const { notifications, unreadCount, markAsRead, markAllRead, syncNotifications } = useNotifications();
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'critical' | 'sales'
  const [syncing, setSyncing] = useState(false);

  const filtered = notifications.filter((n) => {
    if (filter === 'unread') return !n.is_read;
    if (filter === 'critical') return n.severity === 'critical' || n.type === 'low_stock' || n.type === 'out_of_stock';
    if (filter === 'sales') return n.type === 'new_sale' || n.type === 'best_seller';
    return true;
  });

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncNotifications();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {[
            ['all', `All (${notifications.length})`],
            ['unread', `Unread (${unreadCount})`],
            ['critical', 'Stock Alerts'],
            ['sales', 'Sales & Best Sellers'],
          ].map(([key, label]) => (
            <button
              key={key}
              className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw size={14} /> {syncing ? 'Scanning...' : 'Scan Stock & Trends'}
          </button>
          {unreadCount > 0 && (
            <button className="btn btn-primary btn-sm" onClick={markAllRead}>
              <CheckCheck size={15} /> Mark All Read
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 42, textAlign: 'center', color: 'var(--text-muted)' }}>
            <Bell size={28} style={{ opacity: 0.4, marginBottom: 8 }} />
            <div>No notifications in this view.</div>
          </div>
        ) : (
          filtered.map((n) => {
            const badgeClass =
              n.severity === 'critical'
                ? 'badge-danger'
                : n.severity === 'warning'
                  ? 'badge-warning'
                  : n.severity === 'success'
                    ? 'badge-success'
                    : 'badge-info';

            const icon =
              n.type === 'best_seller' ? (
                <Award size={18} color="var(--success)" />
              ) : n.type === 'new_sale' ? (
                <ShoppingBag size={18} color="var(--info)" />
              ) : n.type === 'restock_recommended' ? (
                <Sparkles size={18} color="var(--warning)" />
              ) : (
                <AlertTriangle size={18} color={n.severity === 'critical' ? 'var(--danger)' : 'var(--warning)'} />
              );

            return (
              <div
                key={n.id}
                onClick={() => !n.is_read && markAsRead(n.id)}
                style={{
                  padding: '16px 20px',
                  borderBottom: '1px solid var(--border-color)',
                  background: n.is_read ? 'transparent' : 'var(--accent-soft)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 14,
                  cursor: n.is_read ? 'default' : 'pointer',
                }}
              >
                <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {icon}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14.5 }}>{n.title}</strong>
                      <span className={`badge ${badgeClass}`}>{n.type.replace('_', ' ')}</span>
                      {!n.is_read && <span className="badge badge-accent">New</span>}
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                      {n.message}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                      {formatDateTime(n.created_at)}
                      {n.branch_name ? ` • ${n.branch_name}` : ''}
                    </div>
                  </div>
                </div>

                {!n.is_read && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      markAsRead(n.id);
                    }}
                  >
                    Mark read
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
