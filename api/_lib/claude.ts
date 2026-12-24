// How a Claude call fails (transient or spend cap), read off the SDK's error without importing
// it (LAZY_PACKAGES, vite.config.ts).
//
// SDK retries are off (CLAUDE_MAX_RETRIES): they pause, which the fixed-wait ban forbids.
// Transient failures get one immediate retry (onceMore).

/** The SDK's `maxRetries` for every client: its retries pause between attempts. */
export const CLAUDE_MAX_RETRIES = 0;

/** What an SDK error carries that tells one failure from another. */
interface ErrorShape {
  name?: unknown;
  status?: unknown;
  type?: unknown;
  errorCode?: unknown;
}

const shape = (err: unknown): ErrorShape => (typeof err === 'object' && err !== null ? (err as ErrorShape) : {});

/**
 * A failure one more try may pass: 5xx but 501, stream overloaded or api errors, or failed
 * connection. Not timeouts, nor mid-stream drops (the answer may have started).
 */
export function isTransient(err: unknown): boolean {
  const { name, status, type } = shape(err);
  if (name === 'APIConnectionError') return true;
  if (typeof status === 'number') return status >= 500 && status !== 501;
  return type === 'overloaded_error' || type === 'api_error';
}

// Error codes (`errorCode`) meaning money ran out, not a bad request.
const SPENT_CODES = new Set([
  'enforced_spend_limit_reached',
  'contract_spend_limit_reached',
  'linked_organization_spend_limit_reached',
]);

/**
 * Whether a spend cap or credit is spent, by type and code, never message. The chat treats it
 * as its daily cap. A codeless Console limit 400 stays a reported 500.
 */
export function isSpentLimit(err: unknown): boolean {
  const { type, errorCode } = shape(err);
  return type === 'billing_error' || (typeof errorCode === 'string' && SPENT_CODES.has(errorCode));
}

/** `call`, and once more at once if it failed for a moment (isTransient). */
export async function onceMore<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (!isTransient(err)) throw err;
    return call();
  }
}
