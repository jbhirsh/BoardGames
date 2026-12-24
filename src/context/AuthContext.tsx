import type { ReactNode } from 'react';
import { useAuthState } from '../hooks/useAuth';
import { AuthContext } from './authContextValue';

/**
 * Checks the owner session once, shared by admin controls. Wraps only home, /sign-in, emailed pages
 * and score pads, so rules pages never ask. A pad's is `remembered` (useAuthState): only the
 * owner's past browser asks, for the play log (#627).
 */
export function AuthProvider({ children, remembered = false }: { children: ReactNode; remembered?: boolean }) {
  const value = useAuthState({ remembered });
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
