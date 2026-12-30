// @vitest-environment node
import { streamOf } from './helpers/stream';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_WORKERS,
  realOcr,
  ocrFiles,
  ocrPdf,
  PAGES_PER_WORKER,
  workersFor,
  type OcrDeps,
} from '../../api/_lib/ocrPdf';

// api/_lib/ocrPdf.ts: a scan read by a few workers at once, its pages kept in order.
const engine = vi.hoisted(() => ({
  getDocumentProxy: vi.fn(),
  renderPageAsImage:
    vi.fn<
      (
        doc: unknown,
        page: number,
        options: { scale: number; canvasImport: () => Promise<{ createCanvas: unknown }> },
      ) => Promise<Uint8Array>
    >(),
  createWorker: vi.fn(),
  addWorker: vi.fn(),
  addJob: vi.fn(),
  terminate: vi.fn(),
}));
vi.mock('unpdf', () => ({ getDocumentProxy: engine.getDocumentProxy, renderPageAsImage: engine.renderPageAsImage }));
vi.mock('tesseract.js', () => ({
  createWorker: engine.createWorker,
  createScheduler: () => ({ addWorker: engine.addWorker, addJob: engine.addJob, terminate: engine.terminate }),
}));

const image = (n: number) => new Uint8Array([n]);

/** Deps over `pages` page images; each is read back as "text of <its byte>". */
function fakeDeps(pages: number) {
  const close = vi.fn(async () => {});
  const read = vi.fn((img: Uint8Array) => Promise.resolve(`text of ${img[0]}`));
  const reader = vi.fn<OcrDeps['reader']>(() => Promise.resolve({ read, close }));
  const deps: OcrDeps = {
    pages: () =>
      Promise.resolve({
        length: pages,
        images: () => streamOf(...Array.from({ length: pages }, (_, i) => image(i + 1))),
      }),
    reader,
  };
  return { deps, read, reader, close };
}

describe('workersFor', () => {
  it('is one worker for each core, between one and three', () => {
    expect([0, 1, 2, 3, 4, 64].map(workersFor)).toEqual([1, 1, 2, 3, 3, MAX_WORKERS]);
  });
});

describe('ocrPdf', () => {
  it('puts each page’s text under its marker, in page order, whichever worker is quicker', async () => {
    const { deps, read } = fakeDeps(3);
    // The first page takes the longest.
    read.mockImplementation(async (img) => {
      if (img[0] === 1) await Promise.resolve();
      return `text of ${img[0]}`;
    });
    expect(await ocrPdf(new Uint8Array(), deps, 3)).toBe(
      '[Page 1]\ntext of 1\n\n[Page 2]\ntext of 2\n\n[Page 3]\ntext of 3',
    );
  });

  it('asks for no more workers than there are pages, and one at least', async () => {
    const few = fakeDeps(2);
    await ocrPdf(new Uint8Array(), few.deps, 3);
    expect(few.reader).toHaveBeenCalledWith(2);
    const none = fakeDeps(0);
    await ocrPdf(new Uint8Array(), none.deps, 3);
    expect(none.reader).toHaveBeenCalledWith(1);
  });

  it('closes the workers when the reading fails', async () => {
    const { deps, read, close } = fakeDeps(2);
    read.mockRejectedValue(new Error('engine died'));
    await expect(ocrPdf(new Uint8Array(), deps, 2)).rejects.toThrow('engine died');
    expect(close).toHaveBeenCalledOnce();
  });

  it('refuses a scan too long for its workers before it draws a page or starts an engine', async () => {
    const one = fakeDeps(PAGES_PER_WORKER + 1);
    await expect(ocrPdf(new Uint8Array(), one.deps, 1)).rejects.toThrow(
      `this scan has ${PAGES_PER_WORKER + 1} pages, more than the ${PAGES_PER_WORKER} the site can read`,
    );
    expect(one.reader).not.toHaveBeenCalled();
    const three = fakeDeps(PAGES_PER_WORKER * 3);
    await expect(ocrPdf(new Uint8Array(), three.deps, 3)).resolves.toContain('[Page 120]');
  });
});

describe('ocrFiles', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ocr-files-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reads each PDF in the rules folder and writes its text beside the name', async () => {
    writeFileSync(join(dir, 'azul.pdf'), 'pdf');
    writeFileSync(join(dir, 'catan.pdf'), 'pdf');
    const { deps } = fakeDeps(1);
    await ocrFiles(['azul.pdf', 'catan.pdf'], { rulesDir: dir, outputDir: dir }, deps, 2);
    expect(readFileSync(join(dir, 'azul.txt'), 'utf8')).toBe('[Page 1]\ntext of 1');
    expect(readFileSync(join(dir, 'catan.txt'), 'utf8')).toBe('[Page 1]\ntext of 1');
  });
});

describe('realOcr', () => {
  it('draws each page twice as large with unpdf and reads it with its own workers, language data in the cache folder', async () => {
    engine.getDocumentProxy.mockResolvedValue({ numPages: 2 });
    engine.renderPageAsImage.mockImplementation(async (_doc, page, options) => {
      expect(typeof (await options.canvasImport()).createCanvas).toBe('function');
      return new Uint8Array([page]);
    });
    engine.createWorker.mockImplementation(() => Promise.resolve({ worker: true }));
    engine.addJob.mockResolvedValue({ data: { text: 'words' } });

    const deps = await realOcr('/tmp/cache');
    const source = await deps.pages(new Uint8Array([9]));
    const drawn: Uint8Array[] = [];
    for await (const page of source.images()) drawn.push(page);
    expect(source.length).toBe(2);
    expect(drawn).toEqual([new Uint8Array([1]), new Uint8Array([2])]);
    expect(engine.renderPageAsImage.mock.calls.map(([, page, options]) => [page, options.scale])).toEqual([
      [1, 2],
      [2, 2],
    ]);

    const reader = await deps.reader(2);
    expect(engine.createWorker).toHaveBeenCalledTimes(2);
    expect(engine.createWorker).toHaveBeenCalledWith('eng', 1, { cachePath: '/tmp/cache' });
    expect(engine.addWorker).toHaveBeenCalledTimes(2);
    expect(await reader.read(new Uint8Array([1]))).toBe('words');
    expect(engine.addJob).toHaveBeenCalledWith('recognize', Buffer.from([1]));
    await reader.close();
    expect(engine.terminate).toHaveBeenCalledOnce();
  });
});
