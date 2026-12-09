import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import { NotificationContext, useAuth } from './hooks';

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .get('/notifications')
      .then((res) => {
        if (!active) return;
        setNotifications(res.data.notifications || []);
        setUnreadCount(res.data.unreadCount || 0);
      })
      .catch((err) => {
        console.error('Failed to fetch notifications:', err);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const markAsRead = async (id) => {
    const res = await api.patch(`/notifications/${id}/read`);
    setUnreadCount(res.data.unreadCount);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
  };

  const markAllRead = async () => {
    await api.patch('/notifications/read-all');
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  const syncNotifications = async () => {
    await api.post('/notifications/sync');
    await fetchNotifications();
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications: user ? notifications : [],
        unreadCount: user ? unreadCount : 0,
        fetchNotifications,
        markAsRead,
        markAllRead,
        syncNotifications,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}
