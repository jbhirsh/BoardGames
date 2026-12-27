// Reports box art and rulebooks that stop loading. A paused file store takes every one of them down
// while the site itself stays up. Offline failures are expected, so they aren't reported.

import { captureMessage } from './sentry';

/** A box art file's path (`art/<id>-<hash>.webp`), at the store's address or this site's. */
const ART_PATH = /^\/art\/[^/]+\.webp$/;

const told = new Set<string>();

function pathOf(url: string): string {
  return new URL(url, window.location.href).pathname;
}

/** Whether this is the first failure under `key` this visit, on a device that says it's online. */
function firstOnline(key: string): boolean {
  if (!navigator.onLine || told.has(key)) return false;
  told.add(key);
  return true;
}

/**
 * Listens for box art that fails to load, anywhere on the page. It reports once a visit, as an outage
 * fails every picture. Returns its removal.
 */
export function reportArtFailures(doc: Document = document): () => void {
  told.delete('art');
  const onError = (event: Event) => {
    if (!(event.target instanceof HTMLImageElement)) return;
    const path = pathOf(event.target.src);
    if (!ART_PATH.test(path) || !firstOnline('art')) return;
    captureMessage('Box art failed to load', { level: 'warning', extra: { path }, fingerprint: ['box-art'] });
  };
  // An image's error doesn't bubble, so it is heard on the way down.
  doc.addEventListener('error', onError, true);
  return () => doc.removeEventListener('error', onError, true);
}

/** A rulebook the page couldn't show, once each a visit. `reached`: it isn't out of reach, as far as the page can tell. */
export function reportRulebookFailure(pdf: string, reached: boolean): void {
  const path = pathOf(pdf);
  if (!firstOnline(`rulebook ${path}`)) return;
  captureMessage('Rulebook failed to load', {
    level: 'warning',
    tags: { reached: String(reached) },
    extra: { path },
    fingerprint: ['rulebook', path],
  });
}
