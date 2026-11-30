// How a Claude API call fails, for the chat and the eval alike (a moment's
// trouble worth one more try, or a spend cap that is spent), read off the
// error the Anthropic SDK throws without importing the SDK: it is a lazy
// chunk (vite.config.ts's LAZY_PACKAGES) that a start must not load, so the
// SDK's error classes are matched by the name, status and type each carries.
//
// Every client is built with the SDK's own retries off (CLAUDE_MAX_RETRIES):
// they back off with a pause, which the shared rules' fixed-wait ban rules
// out. A call that fails for a moment on Anthropic's side (an overloaded
// 529, any other 5xx, a connection that failed) gets one immediate retry, with
// no pause, through onceMore; anything else, a timeout included, fails as it
// is.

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
 * A failure on Anthropic's side that one more try may get past: a 5xx (529
 * is overloaded) but a 501, which another try would only repeat, an
 * overloaded or api error sent inside a stream, or a connection that
 * failed before the response. A timeout is not one: the budget it ends is
 * spent. A connection that drops mid-stream reaches here as a bare SDK
 * error with neither, and isn't retried: the answer may have started.
 */
export function isTransient(err: unknown): boolean {
  const { name, status, type } = shape(err);
  if (name === 'APIConnectionError') return true;
  if (typeof status === 'number') return status >= 500 && status !== 501;
  return type === 'overloaded_error' || type === 'api_error';
}

// The error codes (`error.details.error_code`, the SDK's `errorCode`) that
// say money has run out rather than that the request was wrong: the
// organization's monthly cap for its usage tier, its contract's, or the
// linked organization's spend limit or credit.
const SPENT_CODES = new Set([
  'enforced_spend_limit_reached',
  'contract_spend_limit_reached',
  'linked_organization_spend_limit_reached',
]);

/**
 * Whether the API refused because a spend cap or the credit is spent (a
 * `billing_error`, or one of SPENT_CODES), matched on the error's type and
 * code, never its message. The chat answers it as its own daily cap, not as
 * a fault. A Console spend limit that comes back as a plain 400 with no code
 * can't be told from a bad request, so it stays a 500, reported.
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
