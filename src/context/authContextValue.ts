import { createContext } from 'react';
import type { Auth } from '../hooks/useAuth';

/**
 * Defaults to signed out, so components render outside the provider; pages needing the session must
 * be inside one.
 */
export const AuthContext = createContext<Auth>({
  admin: false,
  loaded: true,
  refresh: async () => {},
});
