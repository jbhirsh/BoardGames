// How a Claude API call fails, for the chat and the eval alike, read off the
// error the Anthropic SDK throws without importing the SDK: it is a lazy
// chunk (vite.config.ts's LAZY_PACKAGES) that a start must not load, so the
// SDK's error classes are matched by the name, status and type each carries.
//
// Every client is built with the SDK's own retries off (CLAUDE_MAX_RETRIES):
// they back off with a pause, which the shared rules' fixed-wait ban rules
// out. A call that fails for a moment on Anthropic's side (an overloaded
// 529, any other 5xx, a dropped connection) gets one immediate retry, with
// no pause, through onceMore; anything else, a timeout included, fails as it
// is.

/** The SDK's `maxRetries` for every client: its retries pause between attempts. */
export const CLAUDE_MAX_RETRIES = 0;

/** What an SDK error carries that tells one failure from another. */
interface ErrorShape {
  name?: unknown;
  status?: unknown;
  type?: unknown;
}

const shape = (err: unknown): ErrorShape => (typeof err === 'object' && err !== null ? (err as ErrorShape) : {});

/**
 * A failure on Anthropic's side that one more try may get past: a 5xx (529
 * is overloaded) but a 501, which another try would only repeat, an
 * overloaded or api error sent inside a stream, or a connection that
 * dropped. A timeout is not one: the budget it ends is spent.
 */
export function isTransient(err: unknown): boolean {
  const { name, status, type } = shape(err);
  if (name === 'APIConnectionError') return true;
  if (typeof status === 'number') return status >= 500 && status !== 501;
  return type === 'overloaded_error' || type === 'api_error';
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
