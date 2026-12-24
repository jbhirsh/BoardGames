import { parseWordList } from '../utils/wordList';

// public/words/: ENABLE (about 450 KB compressed) plus additions.txt,
// loaded once as one set.
const ENABLE_URL = '/words/enable.txt';
const ADDITIONS_URL = '/words/additions.txt';

// On a crawling connection, give up and let the dictionary answer instead.
const LOAD_TIMEOUT_MS = 10_000;

let loading: Promise<Set<string> | null> | null = null;

/**
 * The word list, or null if ENABLE wasn't fetched in time; retried next
 * call. Additions are optional: an old service worker lacks them offline.
 */
export function loadWordList(): Promise<Set<string> | null> {
  if (!loading) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);
    const text = (url: string) =>
      fetch(url, { signal: controller.signal }).then((res) =>
        res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`)),
      );
    loading = Promise.all([text(ENABLE_URL), text(ADDITIONS_URL).catch(() => '')])
      .then((texts) => parseWordList(texts.join('\n')))
      .catch(() => {
        loading = null;
        return null;
      })
      .finally(() => clearTimeout(timer));
  }
  return loading;
}
