// Reads a scanned rulebook on the function (#503): pages drawn one by one (unpdf), OCR'd by
// parallel tesseract.js workers. Engine and renderer are injected and lazy. Past MAX_PAGES is
// refused up front: about 4 s a page per worker would exceed the time limit. Imports only what
// Node loads.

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

/**
 * The real renderer and engine. Language data goes to `cachePath` (only temp is writable).
 * Uses unpdf's PDF.js: a second one refuses to start beside it.
 */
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
