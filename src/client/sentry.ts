// Error reporting, loading Sentry's SDK after the page: it was the bundle's
// largest part. Report here, never import '@sentry/react', or it returns to
// the bundle (the build fails). Without a DSN nothing loads.

import { reportFailuresTo } from './graphql';

type Sdk = Pick<typeof import('../instrument'), 'captureException' | 'captureMessage' | 'tagVisit'>;
type Report = (sdk: Sdk) => void;

// How long the SDK waits for the browser to be idle before loading anyway.
const IDLE_WAIT_MS = 3000;
// Wait after a failed SDK fetch (offline, redeployed) before retrying, so repeating errors don't
// refetch.
const RETRY_MS = 10_000;
// The most reports kept while the SDK isn't in.
const MAX_QUEUED = 20;

// startSentry() (src/startSentry.ts) catches errors first; the SDK loads when idle or on first report.
// Until then the first 20 reports queue, uncaught ones sent as unhandled. Early breadcrumbs are lost.
let started = false;
const queue: Report[] = [];
let sdk: Sdk | undefined;
let loading: Promise<void> | undefined;
let failedAt = -Infinity;

function onError(event: ErrorEvent): void {
  const { error: thrown, message } = event as { error: unknown; message: string };
  const error = thrown ?? message;
  report((s) =>
    s.captureException(error, { mechanism: { handled: false, type: 'auto.browser.global_handlers.onerror' } }),
  );
}

function onRejection(event: PromiseRejectionEvent): void {
  const { reason } = event as { reason: unknown };
  report((s) =>
    s.captureException(reason, {
      mechanism: { handled: false, type: 'auto.browser.global_handlers.onunhandledrejection' },
    }),
  );
}

/** Fetches the SDK, once, and sends what was queued; not again soon after a failure. */
function load(): Promise<void> {
  if (!loading && Date.now() - failedAt < RETRY_MS) return Promise.resolve();
  loading ??= import('../instrument').then(
    (module) => {
      sdk = module;
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      for (const send of queue.splice(0)) send(module);
    },
    () => {
      loading = undefined;
      failedAt = Date.now();
    },
  );
  return loading;
}

function report(send: Report): void {
  if (sdk) send(sdk);
  else if (started) {
    if (queue.length < MAX_QUEUED) queue.push(send);
    void load();
  }
}

/**
 * Starts error reporting: catches uncaught errors until the SDK is in, and
 * schedules its loading. Nothing without a DSN.
 */
export function startSentry(dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN): void {
  if (!dsn || started) return;
  started = true;
  reportFailuresTo({ message: captureMessage, tagVisit });
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  if ('requestIdleCallback' in window) window.requestIdleCallback(() => void load(), { timeout: IDLE_WAIT_MS });
  else setTimeout(() => void load(), IDLE_WAIT_MS);
}

/** Reports an error caught by the app: Sentry's captureException. */
export function captureException(error: unknown, context?: Parameters<Sdk['captureException']>[1]): void {
  report((s) => s.captureException(error, context));
}

/** Reports something gone wrong that isn't an error thrown: Sentry's captureMessage. */
export function captureMessage(message: string, context?: Parameters<Sdk['captureMessage']>[1]): void {
  report((s) => s.captureMessage(message, context));
}

/** Tags the visit, so every later event and trace carries it: Sentry's setTag. */
export function tagVisit(key: string, value: string): void {
  report((s) => s.tagVisit(key, value));
}
