import type { ReactNode } from 'react';
import { useAuthState } from '../hooks/useAuth';
import { AuthContext } from './authContextValue';

/**
 * Checks the owner session once, shared by admin controls. Wraps only some pages: home, /sign-in,
 * emailed pages, the wish page, score pads and the owner's own. So rules pages never ask, bar
 * Hogwarts Battle's, for its campaign record. That one, the pads and the owner's own pages are `remembered`
 * (useAuthState). There, only a browser that was the owner's asks.
 */
export function AuthProvider({ children, remembered = false }: { children: ReactNode; remembered?: boolean }) {
  const value = useAuthState({ remembered });
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
