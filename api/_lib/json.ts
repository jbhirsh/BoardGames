// The JSON-only rule for POSTs to /api/graphql (api/_api.ts and
// jsonOnly in _resolvers/index.ts).

/** A request's headers as Node hands them over. */
import { must } from '../../shared/must.ts';

export type Headers = Record<string, string | string[] | undefined>;

/**
 * The second CSRF layer, behind SameSite=Lax. A cross-site form can't send JSON without a
 * preflight the API never answers. So owner mutations must be JSON, by media type alone.
 */
export function isJsonRequest(headers: Headers): boolean {
  const ct = headers['content-type'];
  const value = Array.isArray(ct) ? ct[0] : ct;
  return typeof value === 'string' && must(value.split(';')[0]).trim().toLowerCase() === 'application/json';
}
