// How the API says no: ApiError carries a status and `extensions.code`. Statuses: 400, 403,
// 404, 409, 429, 503, or 502 for outside failures. Anything else is our fault: guarded()
// reports it, answering "Server error".

import { GraphQLError } from 'graphql';
import { reportError } from '../_lib/sentry.js';

const CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_SERVER_ERROR',
  502: 'BAD_GATEWAY',
  503: 'UNAVAILABLE',
  504: 'TIMEOUT',
};

/**
 * A readable refusal. A 502's `cause` is kept for guarded(), never sent. Not as
 * `originalError`: Yoga would mask it as "Unexpected error.".
 */
export class ApiError extends GraphQLError {
  readonly status: number;
  constructor(status: number, message: string, extensions: Record<string, unknown> = {}, cause?: unknown) {
    super(message, { extensions: { code: CODES[status] ?? CODES[500], ...extensions, http: { status } } });
    if (cause !== undefined) this.cause = cause;
    this.status = status;
  }
}

/**
 * Runs an operation: ApiError passes; else reported under `label` as 500. Past `limitMs` answers
 * 504 (votes 10 s, rest 15 s). Work isn't cancelled.
 */
export async function guarded<T>(label: string, limitMs: number, run: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ApiError(504, 'That took too long. Please try again.')), limitMs);
  });
  try {
    return await Promise.race([run(), late]);
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 504) await reportError(`${label} timed out`, err);
      // A 502 that says what failed outside: the owner reads the message, Sentry the cause.
      else if (err.status === 502 && err.cause !== undefined) await reportError(`${label} ${err.message}`, err.cause);
      throw err;
    }
    await reportError(label, err);
    // Nothing about the cause leaks.
    throw new ApiError(500, 'Server error');
  } finally {
    clearTimeout(timer);
  }
}
