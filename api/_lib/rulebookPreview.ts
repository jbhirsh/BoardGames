// Fetching the PDF Claude picked (#391, #503), which the owner then looks at
// in the edit sheet before it goes public. The address is a model's, so the
// fetch is safeFetch's (https, a public address, a size cap); the pages are
// drawn by the owner's browser, never here, so nothing in the site's function
// opens a stranger's PDF before the owner has approved it.
//
// Imports only what Node loads as it stands.

import { lookup } from 'node:dns/promises';
import { safeFetch } from './safeFetch.ts';

/** The largest PDF taken: the biggest rulebook the site holds is well under it. */
const PDF_MAX_BYTES = 40 * 1024 * 1024;
/** How long the download may take; only ends a hang. */
const FETCH_TIMEOUT_MS = 60_000;

/** `%PDF-` at the start, as every PDF begins. */
export const isPdf = (bytes: Uint8Array): boolean =>
  bytes.length > 5 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';

/** The real download of a pick's PDF, refusing the sites in `blocked` too. */
export const fetchPdf = (url: string, blocked: readonly string[], fetchFn: typeof fetch = fetch): Promise<Uint8Array> =>
  safeFetch(
    url,
    { resolve: async (host) => (await lookup(host, { all: true })).map((a) => a.address), fetch: fetchFn },
    { maxBytes: PDF_MAX_BYTES, blocked, timeoutMs: FETCH_TIMEOUT_MS },
  );
