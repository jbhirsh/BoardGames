// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createWorker } from 'tesseract.js';
import {
  addTextLayer,
  baselineAt,
  gutters,
  run,
  shifted,
  strips,
  uprightTurn,
  withFixes,
  withIcons,
} from './add-text-layer.mjs';

vi.mock('tesseract.js', () => ({ createWorker: vi.fn() }));
// The real pdf.js reads the fixtures' text and coordinates; only drawing a
// page, which needs a canvas, is stubbed.
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', async (importActual) => {
  const actual = await importActual();
  return {
    getDocument: vi.fn((options) => ({
      promise: actual.getDocument(options).promise.then((doc) => ({
        numPages: doc.numPages,
        getPage: async (n) => {
          const page = await doc.getPage(n);
          page.render = () => ({ promise: Promise.resolve() });
          return page;
        },
        canvasFactory: {
          create: (width, height) => ({
            canvas: { width, height, toBuffer: (type) => `${type} ${width}x${height}` },
            context: { drawImage: () => {} },
          }),
        },
      })),
    })),
  };
});

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'text-layer-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.mocked(createWorker).mockReset();
  vi.mocked(getDocument).mockClear();
});

/** Writes a PDF of 300x400pt pages to the rules dir, each with the given text drawn on it ('' for a blank scan). */
async function writePdf(name, pageTexts) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pageTexts) {
    const page = doc.addPage([300, 400]);
    if (text) page.drawText(text, { x: 20, y: 200, size: 12, font });
  }
  const bytes = await doc.save();
  writeFileSync(join(dir, name), bytes);
  return bytes;
}

/** The text pdf.js finds on each page of a PDF, with where it starts and how wide it is, in points. */
async function textOf(bytes) {
  const actual = await vi.importActual('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await actual.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(
      items
        .filter((item) => item.str.trim())
        .map((item) => ({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width })),
    );
  }
  return pages;
}

/** A tesseract line: its box and baseline in image pixels, and its words as [text, confidence, x0, x1]. */
const line = ({ top, baseline, words }) => ({
  bbox: { x0: 60, y0: top, x1: 1200, y1: baseline + 12 },
  baseline: { x0: 60, y0: baseline, x1: 1200, y1: baseline },
  words: words.map(([text, confidence, x0, x1]) => ({ text, confidence, bbox: { x0, x1 } })),
});

/** A worker reading every page as these lines. */
const fakeWorker = (lines) => ({
  recognize: vi.fn(() => Promise.resolve({ data: { blocks: [{ paragraphs: [{ lines }] }] } })),
  terminate: vi.fn(() => Promise.resolve()),
});

describe('baselineAt', () => {
  it('follows a sloping baseline, and takes a vertical one at its start', () => {
    const sloping = { baseline: { x0: 0, y0: 100, x1: 200, y1: 120 } };
    expect(baselineAt(sloping, 0)).toBe(100);
    expect(baselineAt(sloping, 100)).toBe(110);
    expect(baselineAt({ baseline: { x0: 50, y0: 30, x1: 50, y1: 90 } }, 80)).toBe(30);
  });
});

describe('addTextLayer', () => {
  it('leaves a PDF with text alone, on any page', async () => {
    const bytes = await writePdf('rules.pdf', ['', 'Setup']);
    const worker = fakeWorker([]);

    await addTextLayer('rules.pdf', worker, dir);

    expect(worker.recognize).not.toHaveBeenCalled();
    expect(new Uint8Array(readFileSync(join(dir, 'rules.pdf')))).toEqual(bytes);
    expect(console.log).toHaveBeenCalledWith('rules.pdf: has text, left alone');
  });

  it('writes the words it reads over where they are on the page', async () => {
    await writePdf('scan.pdf', ['', '']);
    // The 300x400pt page is drawn at 6x (2400px tall), so 6px is a point.
    const worker = fakeWorker([
      line({
        top: 600,
        baseline: 708,
        words: [
          ['Hello', 90, 60, 300],
          ['smudge', 20, 320, 340], // too unsure
          ['—', 95, 340, 350], // no letter or digit
          ['x', 90, 620, 620], // no width
        ],
      }),
      line({ top: 1200, baseline: 1308, words: [['go→', 90, 360, 600]] }), // the arrow Helvetica can't write
      line({ top: 1800, baseline: 1800, words: [['flat', 90, 60, 120]] }), // no height above its baseline
    ]);

    await addTextLayer('scan.pdf', worker, dir);

    // Each page is read once for how it sits (the page has too few words to
    // be sure, so at all four turns) and once to place its words.
    expect(worker.recognize).toHaveBeenCalledTimes(10);
    expect(worker.recognize).toHaveBeenCalledWith('image/png 1800x2400', {}, { blocks: true });
    const written = readFileSync(join(dir, 'scan.pdf'));
    const pages = await textOf(written);
    expect(pages).toHaveLength(2);
    for (const words of pages) {
      expect(words.map((w) => w.str)).toEqual(['Hello', 'go']);
      // Each starts on its baseline (400 - 708/6 = 282pt up), stretched to its printed width.
      const [hello, go] = words;
      expect(hello).toEqual({ str: 'Hello', x: expect.closeTo(10), y: expect.closeTo(282), width: expect.closeTo(40) });
      expect(go).toEqual({ str: 'go', x: expect.closeTo(60), y: expect.closeTo(182), width: expect.closeTo(40) });
    }
    expect(console.log).toHaveBeenCalledWith('scan.pdf: page 1/2, 2 words');
    expect(console.log).toHaveBeenLastCalledWith(
      expect.stringMatching(/^scan\.pdf: 4 words, .* MB -> .* MB, text now found$/),
    );
  });
});

describe('addTextLayer on a textured page', () => {
  it('keeps only the sure words of a line tesseract has little faith in', async () => {
    await writePdf('cover.pdf', ['']);
    const worker = fakeWorker([
      {
        ...line({
          top: 600,
          baseline: 708,
          words: [
            ['oro', 46, 60, 200],
            ['MONSTERS', 91, 220, 600],
          ],
        }),
        confidence: 24,
      },
      { ...line({ top: 1200, baseline: 1308, words: [['Contents', 55, 60, 300]] }), confidence: 73 },
    ]);

    await addTextLayer('cover.pdf', worker, dir);

    const [words] = await textOf(readFileSync(join(dir, 'cover.pdf')));
    expect(words.map((w) => w.str)).toEqual(['MONSTERS', 'Contents']);
  });
});

describe('addTextLayer on a page in columns', () => {
  /** Ten lines, each running across two columns of five words (in image pixels, on a 1800px wide page). */
  const across = Array.from({ length: 10 }, (_, row) =>
    line({
      top: 100 + row * 100,
      baseline: 130 + row * 100,
      words: [90, 250, 410, 570, 730, 940, 1100, 1260, 1420, 1580].map((x) => ['word', 90, x, x + 120]),
    }),
  );

  it('reads it again a column at a time, unless the page is given no columns', async () => {
    await writePdf('two.pdf', ['']);
    const worker = fakeWorker(across);
    await addTextLayer('two.pdf', worker, dir);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringMatching(/^two\.pdf: page 1 read in columns, cut at 0\.(4|5)\d*$/),
    );
    const reads = worker.recognize.mock.calls.length;

    await writePdf('whole.pdf', ['']);
    const other = fakeWorker(across);
    await addTextLayer('whole.pdf', other, dir, { 1: [] });
    // One read fewer than the three of a page found to be in two columns: the whole page, once.
    expect(other.recognize.mock.calls.length).toBe(reads - 2);
    expect(console.log).not.toHaveBeenCalledWith(expect.stringMatching(/^whole\.pdf: .*read in columns/));
  });
});

describe('strips', () => {
  it('cuts a page into the columns between its cuts, or reads it whole', () => {
    expect(strips(1000)).toEqual([[0, 1000]]);
    expect(strips(1000, [0.3, 0.6])).toEqual([
      [0, 300],
      [300, 600],
      [600, 1000],
    ]);
  });
});

describe('gutters', () => {
  /** Lines of five words in each of the given x ranges, one line running across them all unless `apart`. */
  const page = (ranges, { rows = 10, apart = false, headings = 0 } = {}) => {
    const words = ([from, to]) =>
      Array.from({ length: 5 }, (_, k) => {
        const w = (to - from) / 5;
        return ['word', 90, from + k * w, from + k * w + w * 0.9];
      });
    const lines = [];
    for (let row = 0; row < rows; row++) {
      const each = ranges.map(words);
      for (const group of apart ? each : [each.flat()])
        lines.push(line({ top: row * 40, baseline: row * 40 + 30, words: group }));
    }
    for (let h = 0; h < headings; h++) lines.push(line({ top: 0, baseline: 30, words: [['HEADING', 90, 300, 700]] }));
    return lines;
  };

  it('cuts between columns that lines run across, in the middle of the clear band', () => {
    const [cut, ...rest] = gutters(
      page([
        [50, 470],
        [530, 950],
      ]),
      1000,
    );
    expect(rest).toEqual([]);
    expect(cut).toBeGreaterThan(0.47);
    expect(cut).toBeLessThan(0.53);
  });

  it('finds three columns, past a heading that spans the page', () => {
    const cuts = gutters(
      page(
        [
          [20, 310],
          [350, 640],
          [690, 980],
        ],
        { headings: 1 },
      ),
      1000,
    );
    expect(cuts).toHaveLength(2);
  });

  it('leaves a page whole when there is one column, or the columns were already read apart', () => {
    expect(gutters(page([[50, 950]]), 1000)).toEqual([]);
    expect(
      gutters(
        page(
          [
            [50, 470],
            [530, 950],
          ],
          { apart: true },
        ),
        1000,
      ),
    ).toEqual([]);
    expect(gutters([], 1000)).toEqual([]);
  });

  it('takes no cut with too little on one side, such as a table or a margin note', () => {
    expect(
      gutters(
        page(
          [
            [50, 470],
            [530, 950],
          ],
          { rows: 3 },
        ),
        1000,
      ),
    ).toEqual([]);
  });
});

describe('shifted', () => {
  it('moves a line and its words right by the strip it was read in, leaving the original', () => {
    const original = line({ top: 10, baseline: 30, words: [['Hi', 90, 5, 25]] });
    const moved = shifted(original, 100);
    expect(moved.bbox).toEqual({ x0: 160, y0: 10, x1: 1300, y1: 42 });
    expect(moved.baseline).toEqual({ x0: 160, y0: 30, x1: 1300, y1: 30 });
    expect(moved.words[0].bbox).toEqual({ x0: 105, x1: 125 });
    expect(original.bbox.x0).toBe(60);
  });
});

/** A worker that finds `counts[n]` confident words on its nth read. */
const countingWorker = (counts) => {
  let n = 0;
  return {
    recognize: vi.fn(async () => {
      const count = counts[n++] ?? 0;
      const words = Array.from({ length: count }, (_, k) => ['word' + k, 90, 10, 20]);
      return { data: { blocks: [{ paragraphs: [{ lines: [line({ top: 10, baseline: 30, words })] }] }] } };
    }),
  };
};
const source = (rotate = 0) => ({
  rotate,
  getViewport: vi.fn(({ scale, rotation }) => ({ width: 100 * scale, height: 100 * scale, rotation })),
  render: () => ({ promise: Promise.resolve() }),
});
const canvasFactory = {
  create: (width, height) => ({
    canvas: { width, height, toBuffer: () => 'png' },
    context: { drawImage: () => {} },
  }),
};

describe('withFixes', () => {
  const words = (l) => l.words.map((w) => w.text);
  const make = () => [
    line({
      top: 100,
      baseline: 140,
      words: [
        ['place', 90, 100, 160],
        ['the', 90, 170, 200],
        ['Game', 90, 210, 260],
      ],
    }),
    line({
      top: 300,
      baseline: 340,
      words: [
        ['as', 90, 100, 130],
        ['in', 90, 140, 160],
        ['box', 90, 170, 210],
      ],
    }),
  ];

  it('puts a word after the words it follows, ignoring case and punctuation', () => {
    const lines = make();
    expect(withFixes(lines, [{ after: 'Place THE', text: 'big' }])).toEqual([]);
    expect(words(lines[0])).toEqual(['place', 'the', 'big', 'Game']);
    expect(lines[0].words[2]).toMatchObject({ padded: true, confidence: 100, bbox: { x0: 200, x1: 230 } });
  });

  it('puts a heading on its own line above the line that starts with the anchor', () => {
    const lines = make();
    expect(withFixes(lines, [{ before: 'as in box', text: 'OBJECT' }])).toEqual([]);
    expect(lines).toHaveLength(3);
    expect(words(lines[1])).toEqual(['OBJECT']);
    expect(lines[1].bbox.y1).toBeLessThan(lines[2].bbox.y0);
  });

  it('keeps two headings for one line in the order given, one above the other', () => {
    const lines = make();
    withFixes(lines, [
      { before: 'as in box', text: 'FIRST' },
      { before: 'as in box', text: 'SECOND' },
    ]);
    expect(lines.map(words)).toEqual([['place', 'the', 'Game'], ['FIRST'], ['SECOND'], ['as', 'in', 'box']]);
    expect(lines[1].bbox.y1).toBeLessThan(lines[2].bbox.y0);
    expect(lines[2].bbox.y1).toBeLessThan(lines[3].bbox.y0);
  });

  it('returns a fix whose anchor is on no line, and changes nothing for it', () => {
    const lines = make();
    const fix = { after: 'nowhere to be found', text: 'x' };
    expect(withFixes(lines, [fix])).toEqual([fix]);
    expect(lines.map(words)).toEqual([
      ['place', 'the', 'Game'],
      ['as', 'in', 'box'],
    ]);
  });
});

describe('withIcons', () => {
  const viewport = { width: 1000, height: 2000 };
  const icon = (text, x0, x1, y0, y1) => ({ text, x0, x1, y0, y1 });
  const words = (l) => l.words.map((w) => w.text);

  it('puts an icon into the line it sits on, between the words either side of it', () => {
    const lines = [
      line({
        top: 100,
        baseline: 140,
        words: [
          ['roll', 90, 100, 160],
          ['or', 90, 400, 440],
        ],
      }),
    ];
    withIcons(lines, [icon('[Health]', 0.25, 0.3, 0.05, 0.07)], viewport);
    expect(words(lines[0])).toEqual(['roll', '[Health]', 'or']);
    expect(lines[0].words[1]).toEqual({ text: '[Health]', padded: true, confidence: 100, bbox: { x0: 250, x1: 300 } });
  });

  it('drops a word OCR read over the icon, and puts one after the last word at the end', () => {
    const lines = [
      line({
        top: 100,
        baseline: 140,
        words: [
          ['roll', 90, 100, 160],
          ['x', 60, 255, 285],
        ],
      }),
    ];
    withIcons(lines, [icon('[Attack]', 0.25, 0.3, 0.05, 0.07), icon('[Influence]', 0.9, 0.95, 0.05, 0.07)], viewport);
    expect(words(lines[0])).toEqual(['roll', '[Attack]', '[Influence]']);
  });

  it('gives an icon on no line a line of its own, standing on its bottom edge', () => {
    const lines = [line({ top: 100, baseline: 140, words: [['roll', 90, 100, 160]] })];
    withIcons(lines, [icon('[Villain control token]', 0.1, 0.15, 0.5, 0.52)], viewport);
    expect(lines).toHaveLength(2);
    expect(lines[1].bbox).toEqual({ x0: 100, y0: 1000, x1: 150, y1: 1040 });
    expect(lines[1].baseline).toEqual({ x0: 100, y0: 1040, x1: 150, y1: 1040 });
    expect(words(lines[1])).toEqual(['[Villain control token]']);
  });

  it('changes nothing for a page with no icons', () => {
    const lines = [line({ top: 100, baseline: 140, words: [['roll', 90, 100, 160]] })];
    withIcons(lines, undefined, viewport);
    expect(words(lines[0])).toEqual(['roll']);
  });
});

describe('uprightTurn', () => {
  it('leaves a page that already reads, after one read', async () => {
    const worker = countingWorker([120]);
    expect(await uprightTurn(worker, source(), 2, canvasFactory)).toBe(0);
    expect(worker.recognize).toHaveBeenCalledTimes(1);
  });

  it('turns a sideways scan by the turn that reads it, on top of its own rotation', async () => {
    const worker = countingWorker([3, 5, 2, 90]);
    const page = source(90);
    expect(await uprightTurn(worker, page, 2, canvasFactory)).toBe(270);
    expect(page.getViewport.mock.calls.map(([o]) => o.rotation)).toEqual([90, 180, 270, 0]);
  });

  it('leaves a page of pictures, where no turn finds clearly more words', async () => {
    expect(await uprightTurn(countingWorker([4, 9, 5, 12]), source(), 2, canvasFactory)).toBe(0);
  });
});

describe('addTextLayer on a sideways scan', () => {
  it('turns the page upright and reads it column by column', async () => {
    await writePdf('scan.pdf', ['']);
    // Four reads for the turn (the fourth finds the words), then the two columns.
    const worker = countingWorker([0, 0, 0, 90, 30, 20]);

    await addTextLayer('scan.pdf', worker, dir, { 1: [0.5] });

    const { PDFDocument: Pdf } = await vi.importActual('pdf-lib');
    const written = await Pdf.load(readFileSync(join(dir, 'scan.pdf')));
    expect(written.getPage(0).getRotation().angle).toBe(270);
    expect(worker.recognize).toHaveBeenCalledTimes(6);
    expect(console.log).toHaveBeenCalledWith('scan.pdf: page 1 turned 270 degrees to read upright');
    expect(console.log).toHaveBeenCalledWith('scan.pdf: page 1/1, 50 words');
  });
});

describe('addTextLayer with icons', () => {
  it('writes an icon as a word at its place on the page', async () => {
    await writePdf('scan.pdf', ['']);
    const worker = fakeWorker([line({ top: 600, baseline: 708, words: [['gain', 90, 60, 300]] })]);

    await addTextLayer('scan.pdf', worker, dir, {}, { 1: [{ text: '[Health]', x0: 0.5, x1: 0.6, y0: 0.25, y1: 0.3 }] });

    const [words] = await textOf(readFileSync(join(dir, 'scan.pdf')));
    expect(words.map((w) => w.str)).toEqual(['gain', '[Health]']);
  });
});

describe('addTextLayer with fixes', () => {
  it('writes a missing word in with spaces round it, and says when it has no line', async () => {
    await writePdf('scan.pdf', ['']);
    const worker = fakeWorker([line({ top: 600, baseline: 708, words: [['gain', 90, 60, 300]] })]);

    await addTextLayer(
      'scan.pdf',
      worker,
      dir,
      {},
      {},
      {
        1: [
          { after: 'gain', text: 'two' },
          { after: 'zzz', text: 'x' },
        ],
      },
    );

    const [words] = await textOf(readFileSync(join(dir, 'scan.pdf')));
    expect(words.map((w) => w.str)).toEqual(['gain two']);
    expect(vi.mocked(console.log).mock.calls.flat().join('\n')).toContain('no line to put "x" in');
  });
});

describe('run', () => {
  it('goes through every PDF in the rules dir, in order, with one worker', async () => {
    await writePdf('b.pdf', ['B']);
    await writePdf('a.pdf', ['A']);
    writeFileSync(join(dir, 'notes.txt'), 'not a PDF');
    const worker = fakeWorker([]);
    vi.mocked(createWorker).mockResolvedValue(worker);

    await run([], dir);

    expect(createWorker).toHaveBeenCalledExactlyOnceWith('eng');
    expect(vi.mocked(console.log).mock.calls).toEqual([
      ['a.pdf: has text, left alone'],
      ['b.pdf: has text, left alone'],
    ]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('takes only the files named', async () => {
    await writePdf('a.pdf', ['A']);
    await writePdf('b.pdf', ['B']);
    vi.mocked(createWorker).mockResolvedValue(fakeWorker([]));

    await run(['b.pdf'], dir);

    expect(vi.mocked(console.log).mock.calls).toEqual([['b.pdf: has text, left alone']]);
    expect(getDocument).toHaveBeenCalledOnce();
  });
});
