// Whether a request is signed in at all, without Better Auth: the cookie
// check, and a reader of the owner's session that asks for Better Auth's
// (api/_auth.ts, which api/_api.ts loads) only for a request carrying a
// session cookie. Better Auth
// and its crypto packages are a fifth of the API's bundle, a chunk of its
// own that a plain visit's cold start never compiles (#385), so nothing
// here may import it or _auth.ts but by `import()`, which the bundle's
// build check enforces (vite.config.ts, lazyUpFront).

import type { Headers } from './_lib/json.js';
import type { OwnerSession } from './_resolvers/context.js';

// Better Auth's session cookie, under either of its names (`__Secure-` on
// https). A request without one is signed out, with no lookup to make.
const SESSION_COOKIE = /(^|;\s*)(__Secure-)?better-auth\.session_token=/;

/** Whether a request carries a session cookie at all. */
export function hasSessionCookie(cookie: string | string[] | undefined): boolean {
  const value = Array.isArray(cookie) ? cookie.join('; ') : cookie;
  return typeof value === 'string' && SESSION_COOKIE.test(value);
}

/** Reads a request's owner session (ownerSessionReader in api/_auth.ts). */
export type OwnerSessionReader = (headers: Headers) => Promise<OwnerSession>;

/**
 * The owner-session reader the API injects: signed out at once for a request
 * with no session cookie, and otherwise the reader `load` gives, loaded on
 * the first such request. A load that fails is reported and counts as
 * signed out, as a session that can't be read does (ownerSessionReader),
 * rather than failing the public's reads with it.
 */
export function lazyOwnerSession(
  load: () => Promise<OwnerSessionReader>,
  report: (err: unknown) => Promise<void>,
): OwnerSessionReader {
  return async (headers) => {
    if (!hasSessionCookie(headers.cookie)) return { owner: false };
    let read: OwnerSessionReader;
    try {
      read = await load();
    } catch (err) {
      await report(err);
      return { owner: false };
    }
    return read(headers);
  };
}
