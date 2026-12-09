import { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import { BranchContext, useAuth } from './hooks';

export function BranchProvider({ children }) {
  const { user } = useAuth();
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');

  const fetchBranches = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get('/branches');
      setBranches(res.data.branches || []);
    } catch (err) {
      console.error('Failed to fetch branches:', err);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .get('/branches')
      .then((res) => {
        if (active) setBranches(res.data.branches || []);
      })
      .catch((err) => {
        console.error('Failed to fetch branches:', err);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const visibleBranches = user ? branches : [];
  const activeBranch =
    visibleBranches.find((b) => String(b.id) === String(selectedBranchId)) || null;

  return (
    <BranchContext.Provider
      value={{
        branches: visibleBranches,
        selectedBranchId,
        setSelectedBranchId,
        activeBranch,
        refreshBranches: fetchBranches,
      }}
    >
      {children}
    </BranchContext.Provider>
  );
}
