import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);
export const BranchContext = createContext(null);
export const NotificationContext = createContext(null);
export const ThemeContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

export function useBranches() {
  return useContext(BranchContext);
}

export function useNotifications() {
  return useContext(NotificationContext);
}

export function useTheme() {
  return useContext(ThemeContext);
}
