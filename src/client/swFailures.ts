// Reports service worker failures to Sentry via the page (#360), since the worker can't load
// Sentry. Sends only kind and filtered pathname, so /poll/<id> links stay private; once per
// visit. Words copy sw/shell.ts, held equal by a test.

import { filterTokens } from '../utils/emailedLinks';
import { captureException, captureMessage } from './sentry';

export const FAILURE_MESSAGE = 'gameroom-failure';
export const FAILURE_KINDS = ['install', 'cache-write', 'art-save', 'heal', 'rulebook-save'] as const;

const told = new Set<string>();

function cleanPath(path: unknown): string | undefined {
  if (typeof path !== 'string') return undefined;
  try {
    return filterTokens(new URL(path, window.location.origin).pathname);
  } catch {
    return undefined;
  }
}

function onMessage(event: MessageEvent): void {
  const { data } = event as { data: unknown };
  if (typeof data !== 'object' || data === null) return;
  const { type, kind, path } = data as { type?: unknown; kind?: unknown; path?: unknown };
  if (type !== FAILURE_MESSAGE) return;
  if (!FAILURE_KINDS.some((known) => known === kind)) return;
  const where = cleanPath(path);
  const key = `${String(kind)} ${where ?? ''}`;
  if (told.has(key)) return;
  told.add(key);
  captureMessage(`Service worker failed: ${String(kind)}`, {
    level: 'warning',
    tags: { kind: String(kind) },
    ...(where ? { extra: { path: where } } : {}),
    fingerprint: ['service-worker', String(kind), where ?? ''],
  });
}

/** Reports the worker's failures, and a registration that failed (not while offline, when nothing could register). */
export function reportWorkerFailures(): void {
  navigator.serviceWorker.addEventListener('message', onMessage);
  navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
    if (navigator.onLine) captureException(error, { tags: { kind: 'registration' } });
  });
}
