import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { BranchProvider } from './context/BranchContext';
import { NotificationProvider } from './context/NotificationContext';
import { ThemeProvider } from './context/ThemeContext';
import { useAuth } from './context/hooks';
import { BranchesPage } from './pages/BranchesPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import { LookupPage } from './pages/LookupPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PosPage } from './pages/PosPage';
import { SalesHistoryPage } from './pages/SalesHistoryPage';
import { UsersPage } from './pages/UsersPage';

const ADMIN_LOGIN_PATH = import.meta.env.VITE_ADMIN_LOGIN_PATH || '/iq-vault-access';

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading, isAdmin } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        Loading StockIQ...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && !isAdmin) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BranchProvider>
          <NotificationProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage portal="staff" />} />
                <Route path={ADMIN_LOGIN_PATH} element={<LoginPage portal="admin" />} />
                <Route
                  element={
                    <ProtectedRoute>
                      <Layout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<DashboardPage />} />
                  <Route path="/pos" element={<PosPage />} />
                  <Route path="/inventory" element={<InventoryPage />} />
                  <Route path="/lookup" element={<LookupPage />} />
                  <Route path="/branches" element={<BranchesPage />} />
                  <Route path="/sales" element={<SalesHistoryPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route
                    path="/iq-staff-console"
                    element={
                      <ProtectedRoute adminOnly={true}>
                        <UsersPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </NotificationProvider>
        </BranchProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
