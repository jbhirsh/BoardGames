// Reads a scanned rulebook on the site's own function (#503): the pages are
// drawn one by one (unpdf) and a few tesseract.js workers read them side
// by side, so a long scan takes a fraction of its single-worker time. Approve
// uses it when a PDF has too little text to answer from (a scan), where the
// old job ran the same engine in a child process on a runner.
//
// The engine and the page renderer are injected (the real ones load on first
// use, so nothing but a scan pays for them), and a rulebook past MAX_PAGES is
// refused before any page is drawn: a scan that long would not finish inside
// the function's time (measured: about 4 seconds a page for one worker, and
// three workers on four cores read twelve pages in 40% of the time). The
// pages are drawn by unpdf's PDF.js, as a second one can't run beside it.
// Imports only what Node loads as it stands.

import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

/** Pages each worker can read, with room to spare, inside the function's 300 seconds. */
export const PAGES_PER_WORKER = 40;

/** The most workers read at once. */
export const MAX_WORKERS = 3;

/** How many workers this machine can keep busy: one for each core, up to MAX_WORKERS. */
export const workersFor = (cores: number): number => Math.min(MAX_WORKERS, Math.max(1, cores));

interface PageSource {
  /** How many pages the PDF has. */
  length: number;
  /** Each page as an image the engine reads. */
  images: () => AsyncIterable<Uint8Array>;
}

interface Reader {
  /** The text on one page image. */
  read: (image: Uint8Array) => Promise<string>;
  close: () => Promise<void>;
}

export interface OcrDeps {
  pages: (pdf: Uint8Array) => Promise<PageSource>;
  /** A reader that works on up to `workers` pages at once. */
  reader: (workers: number) => Promise<Reader>;
}

/** The PDF's text, each page under its marker as extract-rules-text.mjs writes them. */
export async function ocrPdf(pdf: Uint8Array, deps: OcrDeps, workers: number): Promise<string> {
  const source = await deps.pages(pdf);
  const most = PAGES_PER_WORKER * workers;
  if (source.length > most)
    throw new Error(`this scan has ${source.length} pages, more than the ${most} the site can read`);
  const images: Uint8Array[] = [];
  for await (const image of source.images()) images.push(image);
  const reader = await deps.reader(Math.min(workers, Math.max(images.length, 1)));
  try {
    const texts = await Promise.all(images.map((image) => reader.read(image)));
    return texts.map((text, i) => `[Page ${i + 1}]\n${text}`).join('\n\n');
  } finally {
    await reader.close();
  }
}

/** The seam extract-rules-text.mjs's rulesTextOf takes: reads each PDF in `rulesDir` and writes its `.txt` to `outputDir`. */
export async function ocrFiles(
  files: string[],
  dirs: { rulesDir: string; outputDir: string },
  deps: OcrDeps,
  workers: number,
): Promise<void> {
  for (const file of files) {
    const text = await ocrPdf(await readFile(join(dirs.rulesDir, file)), deps, workers);
    await writeFile(join(dirs.outputDir, `${basename(file, '.pdf')}.txt`), text);
  }
}

/** The real renderer and engine, loaded now; the engine's language data lands in `cachePath` (a function's disk is read-only but for its temp folder). The pages are drawn with unpdf's own PDF.js, the one that read the text: a second PDF.js in the process refuses to start beside it (its API and worker versions differ). */
export async function realOcr(cachePath: string): Promise<OcrDeps> {
  const [{ getDocumentProxy, renderPageAsImage }, { createScheduler, createWorker }] = await Promise.all([
    import('unpdf'),
    import('tesseract.js'),
  ]);
  return {
    async pages(bytes) {
      const doc = await getDocumentProxy(new Uint8Array(bytes));
      return {
        length: doc.numPages,
        images: async function* () {
          for (let page = 1; page <= doc.numPages; page++)
            yield renderPageAsImage(doc, page, { scale: 2, canvasImport: () => import('@napi-rs/canvas') });
        },
      };
    },
    async reader(workers) {
      const scheduler = createScheduler();
      const made = await Promise.all(Array.from({ length: workers }, () => createWorker('eng', 1, { cachePath })));
      for (const worker of made) scheduler.addWorker(worker);
      return {
        read: async (image) => (await scheduler.addJob('recognize', Buffer.from(image))).data.text,
        close: async () => {
          await scheduler.terminate();
        },
      };
    },
  };
}
