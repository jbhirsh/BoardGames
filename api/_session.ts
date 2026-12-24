// The cookie check and owner-session reader. Better Auth, a fifth of the bundle, loads only for
// /api/auth/* or a request with a session cookie (#385). Import Better Auth or _auth.ts only by
// `import()` (vite.config.ts, lazyUpFront).

import type { Headers } from './_lib/json.js';
import type { OwnerSession } from './_resolvers/context.js';

// Better Auth's session cookie, under either of its names (`__Secure-` on
// https). A request without one is signed out, with no lookup to make.
const SESSION_COOKIE = /(^|;\s*)(__Secure-)?better-auth\.session_token=/;

/** Whether a request carries a session cookie at all. */
export function hasSessionCookie(cookie: string | string[] | undefined): boolean {
  return SESSION_COOKIE.test(Array.isArray(cookie) ? cookie.join('; ') : (cookie ?? ''));
}

/** Reads a request's owner session (ownerSessionReader in api/_auth.ts). */
export type OwnerSessionReader = (headers: Headers) => Promise<OwnerSession>;

/**
 * The injected owner-session reader: signed out without a cookie, else `load`ed. A failed load
 * is reported and signed out, so public reads don't fail.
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
