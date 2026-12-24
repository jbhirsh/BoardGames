import { safeStorage } from './safeStorage';

// This browser's anonymous voter id, for wishlist votes and poll ballots
// (#291): one browser, one voter.

const ANON_KEY = 'wishlist:anonId';

/**
 * The anonymous id shape the votes API accepts (ANON_RE in api/_lib/ids.ts).
 * src can't import api, so it is mirrored here and a test keeps them in step.
 */
export const ANON_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;

// This load's id when localStorage is blocked or full, so voting works
// unremembered.
let sessionAnonId: string | null = null;

/**
 * The voter id. A value the API would reject (ignored on GET, 400 on vote)
 * is replaced; storage failure uses memory.
 */
export function getAnonId(): string {
  const stored = safeStorage.get(ANON_KEY);
  if (stored !== null && ANON_ID_RE.test(stored)) return stored;
  const id = crypto.randomUUID();
  if (safeStorage.set(ANON_KEY, id)) return id;
  sessionAnonId ??= id;
  return sessionAnonId;
}
