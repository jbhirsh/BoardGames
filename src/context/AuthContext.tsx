import type { ReactNode } from 'react';
import { useAuthState } from '../hooks/useAuth';
import { AuthContext } from './authContextValue';

/**
 * Checks the owner session once and shares it with every admin control on
 * the page (SignInPage, AdminPanel, CardEditButton), which switch admin
 * mode on. It wraps only the home page, /sign-in, the emailed links' pages and
 * the score pads, each with an instance of its own, so the rules and
 * word-checker pages never ask the API for the session. A score pad's is
 * `remembered` (useAuthState): it asks only in a browser that was the owner's,
 * for the play log (#627), so a visitor's pad never asks.
 */
export function AuthProvider({ children, remembered = false }: { children: ReactNode; remembered?: boolean }) {
  const value = useAuthState({ remembered });
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
