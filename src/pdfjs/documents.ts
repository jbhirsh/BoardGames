// First, so the methods pdf.js expects are there before its code runs.
import './polyfills';
import {
  getDocument,
  PDFWorker,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist';
import { pageText, type PageText, type TextRun } from '../utils/pdfSearch';
import { startWorker } from './startWorker';
import { savedCopy, type Online } from './saved';

// Rulebooks on one worker, with look-ahead: a cited tab's rulebook draws its page unseen, so taps
// are instant. Only when saved offline, or cheap (about 1MB, fast non-mobile; warmWay).

// The decoders for JPEG 2000 and JBIG2 images, and the fonts PDFs name but
// don't embed. vite.config.ts copies them from pdfjs-dist into the build.
const ASSETS = '/pdfjs/';
// The rulebooks kept open, at most: each holds its cited page's images, and
// a phone's memory is short.
const KEEP = 2;
// How wide the out-of-sight drawing is: what is kept doesn't depend on it.
const WARM_WIDTH = 64;
// How long warm drawing may hold the queue; past it, reader pages proceed.
export const WARM_TURN_MS = 2500;
// Delay before dropping a released rulebook's drawings, so cancelled ones stop (pdf.js allows 100
// ms).
export const TIDY_MS = 250;
// Marks warm requests, which the service worker answers without saving: WARM_PARAM
// (utils/offline.ts), duplicated since no code is shared. A query, not a header, which would
// preflight.
const WARM_PARAM = 'warm';

/** The address a warm asks for: the rulebook's own, marked. */
function warmed(src: string): string {
  const url = new URL(src, location.href);
  url.searchParams.set(WARM_PARAM, '1');
  // A path stays a path, as the page spelled it.
  return /^[a-z][a-z0-9+.-]*:/i.test(src) ? url.href : `${url.pathname}${url.search}${url.hash}`;
}

// One lazy worker for all rulebooks, our entry installing polyfills first. Passed as `worker` so
// destroying a document keeps it. A failed one is replaced, so offline failures can retry online.
let shared: { worker: PDFWorker; broken: boolean; port: Worker } | null = null;
export function sharedWorker() {
  if (!shared || shared.broken) {
    const port = startWorker();
    const current = { worker: new PDFWorker({ port: port as never }), broken: false, port };
    port.addEventListener('error', () => {
      current.broken = true;
    });
    shared = current;
  }
  return shared;
}

/**
 * Opens a rulebook on the shared worker. `warm` marks its requests as a warm's
 * (WARM_PARAM, in the address), which the service worker answers without
 * saving the file.
 */
export function openDocument(src: string, warm = false): PDFDocumentLoadingTask {
  return getDocument({
    url: warm ? warmed(src) : src,
    worker: sharedWorker().worker,
    wasmUrl: `${ASSETS}wasm/`,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    // The colour profile for CMYK images, which the worker's own fetching
    // (below) otherwise warns it hasn't got.
    iccUrl: `${ASSETS}iccs/`,
    // Fetch only needed parts (both flags: streaming fetches everything).
    disableAutoFetch: true,
    disableStream: true,
    // The worker fetches decoders and fonts itself. Otherwise it asks through the last-opened
    // rulebook; if that closed, pages wait forever.
    useWorkerFetch: true,
    // The worker hands the page pixels, not OffscreenCanvas bitmaps. WebKit swapped or blanked
    // those about one load in three (Catan's p. 5).
    isOffscreenCanvasSupported: false,
  });
}

type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;

export interface PageTextData {
  content: TextContent;
  runs: TextRun[];
  text: PageText;
}

/** A page's text, the same items the text layer draws, so offsets line up. */
async function readText(doc: PDFDocumentProxy, n: number): Promise<PageTextData> {
  const page = await doc.getPage(n);
  // Normalized, so a printed "ﬁ" ligature reads (and is found) as "fi".
  const content = await page.getTextContent({ includeMarkedContent: true });
  const runs = content.items.filter((item): item is TextRun & typeof item => 'str' in item);
  return { content, runs, text: pageText(runs) };
}

/** Page `n`'s text, read once into `texts` (pdf.js reads it afresh each time it is asked). */
export function textOf(
  texts: Map<number, Promise<PageTextData>>,
  doc: PDFDocumentProxy,
  n: number,
): Promise<PageTextData> {
  let text = texts.get(n);
  if (!text) {
    text = readText(doc, n);
    // A page that failed to load can be asked for again.
    text.catch(() => texts.delete(n));
    texts.set(n, text);
  }
  return text;
}

interface Kept {
  task: PDFDocumentLoadingTask;
  texts: Map<number, Promise<PageTextData>>;
  /** The pages drawn out of sight, or being drawn: settled once they are. */
  warmed: Map<number, Promise<void>>;
  /** How many readers show it. */
  readers: number;
  /** Opened by a warm that fetches only its ranges, and not yet shown, so not yet saved for offline. */
  partial: boolean;
}

// The kept rulebooks by URL, the least recently used first.
const kept = new Map<string, Kept>();

/** Closes the least recently used rulebooks past the limit that no reader shows. */
function trim() {
  for (const [src, entry] of kept) {
    if (kept.size <= KEEP) return;
    if (entry.readers > 0) continue;
    kept.delete(src);
    void entry.task.destroy();
  }
}

/** Whether a rulebook can be kept without closing one a reader shows. */
function roomFor(src: string): boolean {
  return kept.has(src) || [...kept.values()].filter((entry) => entry.readers > 0).length < KEEP;
}

/** Moves a kept rulebook to the back, the most recently used. */
function touch(src: string, entry: Kept) {
  kept.delete(src);
  kept.set(src, entry);
}

/** The kept rulebook at `src`, or one opened now (if roomFor), fetching only ranges if `partial`. */
function keep(src: string, partial: boolean): Kept {
  let entry = kept.get(src);
  if (!entry) {
    const opened: Kept = { task: openDocument(src, partial), texts: new Map(), warmed: new Map(), readers: 0, partial };
    // One that won't open is let go, so a reader opens it afresh (and says so).
    opened.task.promise.catch(() => {
      if (kept.get(src) === opened) kept.delete(src);
    });
    entry = opened;
  }
  touch(src, entry);
  trim();
  return entry;
}

/**
 * Once no reader shows a kept rulebook, drops its drawn images, keeping little beyond structure.
 * One still warming can't be tidied, so it closes.
 */
function tidy(src: string, entry: Kept) {
  setTimeout(() => {
    const idle = () => entry.readers === 0 && kept.get(src) === entry;
    if (!idle()) return;
    entry.task.promise
      .then((doc) => doc.cleanup())
      .then(
        () => entry.warmed.clear(),
        () => {
          if (!idle()) return;
          kept.delete(src);
          void entry.task.destroy();
        },
      );
  }, TIDY_MS);
}

/**
 * The kept rulebook at `src` for a reader, with text read so far, or null. `release` leaves it
 * kept, tidied.
 */
export function heldDocument(
  src: string,
): { promise: Promise<PDFDocumentProxy>; texts: Map<number, Promise<PageTextData>>; release: () => void } | null {
  const entry = kept.get(src);
  if (!entry) return null;
  entry.readers++;
  touch(src, entry);
  if (entry.partial) {
    // Now shown, so the service worker saves it whole, which the warm requests declined.
    entry.partial = false;
    void fetch(src, { method: 'HEAD' }).catch(() => {});
  }
  let held = true;
  return {
    promise: entry.task.promise,
    texts: entry.texts,
    release: () => {
      if (!held) return;
      held = false;
      entry.readers--;
      if (entry.readers === 0) tidy(src, entry);
    },
  };
}

interface Connection {
  saveData?: boolean;
  effectiveType?: string;
  type?: string;
}

/** What warmWay reads of the browser: online, the connection where it says, and the service worker. */
export interface Browser extends Online {
  connection?: Connection;
}

/**
 * How to prefetch an unasked rulebook: 'saved' (no data), 'ranges' (just the page, on fast,
 * non-mobile, not Save-Data), else null. Browsers silent about connection get none.
 */
export async function warmWay(
  src: string,
  nav: Browser = navigator as Browser,
  store: CacheStorage | undefined = globalThis.caches,
): Promise<'saved' | 'ranges' | null> {
  if (await savedCopy(src, nav, store)) return 'saved';
  const connection = nav.connection;
  if (nav.onLine === false || !connection || connection.saveData) return null;
  return connection.effectiveType === '4g' && connection.type !== 'cellular' ? 'ranges' : null;
}

/** A promise that settles with `work`, or after `ms` if that is sooner. */
function within(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Warms page `n` ahead of a tap, if warmWay and room allow, outside the queue. Resolves to the
 * queued drawing (released after WARM_TURN_MS), or null if pointless, warmed or unloadable
 * (failures may retry).
 */
export async function warmPage(src: string, n: number): Promise<(() => Promise<void>) | null> {
  const way = await warmWay(src);
  if (!way || !roomFor(src)) return null;
  const entry = keep(src, way === 'ranges');
  if (entry.warmed.has(n)) return null;
  let doc: PDFDocumentProxy;
  let page: PDFPageProxy;
  try {
    doc = await entry.task.promise;
    page = await doc.getPage(n);
  } catch {
    return null;
  }
  return () => {
    let warming = entry.warmed.get(n);
    if (!warming) {
      const scale = WARM_WIDTH / page.getViewport({ scale: 1 }).width;
      const canvas = document.createElement('canvas');
      warming = Promise.all([
        // The reader's own drawing asks the same way, so it uses what this one leaves.
        page.render({ canvas, viewport: page.getViewport({ scale }) }).promise,
        textOf(entry.texts, doc, n),
      ]).then(
        () => {},
        () => {
          entry.warmed.delete(n);
        },
      );
      entry.warmed.set(n, warming);
    }
    return within(warming, WARM_TURN_MS);
  };
}

/** Closes every kept rulebook. */
export function closeKept(): void {
  for (const entry of kept.values()) void entry.task.destroy();
  kept.clear();
}

let readers = 0;

/**
 * Registers an open reader, returning its close call. With none open, kept rulebooks close; tab
 * changes open the next reader in the same commit, first.
 */
export function readerOpens(): () => void {
  readers++;
  return () => {
    readers--;
    queueMicrotask(() => {
      if (readers === 0) closeKept();
    });
  };
}
