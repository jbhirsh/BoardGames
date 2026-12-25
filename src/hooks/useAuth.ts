import { useCallback, useEffect, useState } from 'react';
import { request } from '../client/graphql';
import { safeStorage } from '../client/safeStorage';
import { SessionDocument } from '../gql/graphql';

interface AuthState {
  /** True when this browser's session is the owner's. */
  admin: boolean;
  loaded: boolean;
}

export interface Auth extends AuthState {
  /**
   * Asks again, after something changed the session without leaving the
   * page: a passkey sign-in, a passkey added, a sign-out. A Google sign-in
   * comes back through a redirect, which loads the page afresh.
   */
  refresh: () => Promise<void>;
}

/**
 * Last seen as owner (#627): set or cleared by answered checks only. Grants nothing (the API checks
 * each request); keeps her controls offline and lets selective pages ask.
 */
export const OWNER_KEY = 'gameroom:owner';

/**
 * A window event: the session changed outside this hook, so ask again. The screenshot run's switch
 * sends it. A hook that heard it cancels it, so the sender knows an answer is coming.
 */
export const SESSION_CHANGED = 'gameroom:session-changed';

/** Whether this browser was the owner's at the last check that answered. */
export const wasOwner = (): boolean => safeStorage.get(OWNER_KEY) === '1';

/** Whether the session is the owner's, by Query.session, or null when no answer came. */
async function readAdmin(signal?: AbortSignal): Promise<boolean | null> {
  const result = await request(SessionDocument, {}, signal);
  if (result.ok) {
    if (result.data.session.admin) safeStorage.set(OWNER_KEY, '1');
    else safeStorage.remove(OWNER_KEY);
    return result.data.session.admin;
  }
  // An error the API answered with is "not signed in"; no answer at all keeps the last one.
  return result.code === undefined ? wasOwner() : false;
}

/**
 * Owner session, checked per load and on refresh(). `remembered` asks only where wasOwner, so
 * visitor score pads never ask and read signed out.
 */
export function useAuthState({ remembered = false }: { remembered?: boolean } = {}): Auth {
  const [skip] = useState(() => remembered && !wasOwner());
  const [state, setState] = useState<AuthState>({ admin: false, loaded: skip });

  useEffect(() => {
    if (skip) return;
    const controller = new AbortController();
    void readAdmin(controller.signal).then((admin) => {
      if (controller.signal.aborted) return;
      setState({ admin: admin === true, loaded: true });
    });
    return () => controller.abort();
  }, [skip]);

  const refresh = useCallback(async () => {
    setState({ admin: (await readAdmin()) === true, loaded: true });
  }, []);

  useEffect(() => {
    const again = (event: Event) => {
      event.preventDefault();
      void refresh();
    };
    window.addEventListener(SESSION_CHANGED, again);
    return () => window.removeEventListener(SESSION_CHANGED, again);
  }, [refresh]);

  return { ...state, refresh };
}
