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
 * Whether this browser was last seen signed in as the owner (#627): set by
 * each check that says so and cleared by each that says not, never by one
 * that got no answer. A flag only, which opens nothing: the API checks the
 * session on every request. It lets the owner's controls stay while she's
 * offline, and lets a page that doesn't ask everyone ask her.
 */
export const OWNER_KEY = 'gameroom:owner';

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
 * Owner session state, checked once per page load and on refresh().
 * `remembered` asks only where this browser was the owner's (wasOwner), as a
 * score pad does, so a visitor's page never asks: it reads as signed out.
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

  return { ...state, refresh };
}
