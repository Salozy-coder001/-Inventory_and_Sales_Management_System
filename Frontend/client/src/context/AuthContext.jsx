import { useEffect, useState } from 'react';
import api from '../api/client';
import { AuthContext } from './hooks';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('stockiq_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('stockiq_token')));

  useEffect(() => {
    const token = localStorage.getItem('stockiq_token');
    if (!token) return;

    let active = true;
    api
      .get('/auth/me')
      .then((res) => {
        if (!active) return;
        setUser(res.data.user);
        localStorage.setItem('stockiq_user', JSON.stringify(res.data.user));
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('stockiq_token');
        localStorage.removeItem('stockiq_user');
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = async (email, password, isAdminPortal = false) => {
    const endpoint = isAdminPortal ? '/auth/admin-login' : '/auth/login';
    const res = await api.post(endpoint, { email, password });
    localStorage.setItem('stockiq_token', res.data.token);
    localStorage.setItem('stockiq_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    localStorage.setItem('stockiq_token', res.data.token);
    localStorage.setItem('stockiq_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('stockiq_token');
    localStorage.removeItem('stockiq_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAdmin: user?.role === 'admin',
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
