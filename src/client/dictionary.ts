import * as Sentry from './sentry';
import { isMissingPage, readDefinitions } from '../utils/wiktionary';
import type { Meaning } from '../utils/wiktionary';

// Wiktionary's keyless REST definition API. The checker stops waiting after
// this timeout, as the dictionary only adds meanings or a second opinion.
const DICTIONARY_URL = 'https://en.wiktionary.org/api/rest_v1/page/definition/';
const DICTIONARY_TIMEOUT_MS = 5000;

/**
 * Playable with meanings, not playable (404 or nothing counts,
 * utils/wiktionary.ts), or null if the dictionary failed.
 */
export type Lookup = { found: true; meanings: Meaning[] } | { found: false } | null;

let reportedUnreachable = false;
let reportedUnexpected = false;

/**
 * Reports the dictionary unreachable to Sentry once per load, so outages
 * show (#186). 404s, 429s (one visitor limited) and offline aren't reported.
 */
function reportUnreachable(status: number | 'timeout' | 'network error') {
  if (reportedUnreachable || status === 429 || navigator.onLine === false) return;
  reportedUnreachable = true;
  Sentry.captureMessage('word checker: dictionary unreachable', { level: 'warning', extra: { status } });
}

/** Tells Sentry, once per page load, of a body the checker can't read. */
function reportUnexpected() {
  if (reportedUnexpected) return;
  reportedUnexpected = true;
  Sentry.captureMessage('word checker: unexpected dictionary response', { level: 'warning' });
}

/** Asks Wiktionary whether `word` (lowercase letters) is a playable word. */
export async function lookUp(word: string): Promise<Lookup> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DICTIONARY_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(`${DICTIONARY_URL}${encodeURIComponent(word)}`, { signal: controller.signal });
    } catch {
      reportUnreachable(controller.signal.aborted ? 'timeout' : 'network error');
      return null;
    }
    const missing = res.status === 404;
    if (!res.ok && !missing) {
      reportUnreachable(res.status);
      return null;
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      // A body that isn't JSON, or one cut off by the timeout.
      if (controller.signal.aborted) reportUnreachable('timeout');
      else if (missing) reportUnreachable(404);
      else reportUnexpected();
      return null;
    }
    if (missing) {
      // Only the API's own "no such page" says the word isn't there.
      if (isMissingPage(data)) return { found: false };
      reportUnreachable(404);
      return null;
    }
    const reading = readDefinitions(data, word);
    if (!reading) {
      reportUnexpected();
      return null;
    }
    return reading.playable ? { found: true, meanings: reading.meanings } : { found: false };
  } finally {
    clearTimeout(timer);
  }
}
