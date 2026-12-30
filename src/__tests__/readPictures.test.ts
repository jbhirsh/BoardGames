// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OPS, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { existsSync } from 'node:fs';
import {
  PDFJS_ASSETS,
  READING_MAX,
  askFor,
  claudeAsk,
  commandOf,
  layout,
  overlap,
  pagesOf,
  parseReadings,
  pictureBoxes,
  plain,
  readPage,
  readingsFile,
  readingsFrom,
  run,
  runFromReadings,
  snapAll,
  snapBox,
  writePages,
  writeReadings,
  type Ask,
  type Box,
  type Reading,
} from '../../scripts/read-pictures';

// Reading what a rulebook shows only as pictures into its PDF (#615, scripts/read-pictures.ts).

const unit: Box = [0, 0, 1, 1];
const reading = (text: string, box: Box = [0.1, 0.1, 0.5, 0.3]): Reading => ({ near: 'x', text, box });
const wide = (t: string, s: number) => t.length * s * 0.5;

/** 100x150 pages, small so each draws fast; `withPicture` pages have a 25x15 picture 10 from left and top. */
async function samplePdf(pages = 2, withPicture: readonly number[] = []): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const canvas = createCanvas(10, 6);
  canvas.getContext('2d').fillRect(0, 0, 10, 6);
  const image = await doc.embedPng(canvas.toBuffer('image/png'));
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([100, 150]);
    page.drawText(`Page ${i} rules`, { x: 10, y: 112.5, size: 4.5, font });
    if (withPicture.includes(i)) page.drawImage(image, { x: 10, y: 125, width: 25, height: 15 });
  }
  return doc.save();
}

/** The sample's picture as fractions of its page. */
const samplePicture: Box = [0.1, 10 / 150, 0.35, 25 / 150];

async function textOf(bytes: Uint8Array, number: number): Promise<string> {
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const page = await doc.getPage(number);
  return (await page.getTextContent()).items
    .map((i) => ('str' in i ? i.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ');
}

describe('parseReadings', () => {
  it('keeps readings with words and a box, clamped to the page', () => {
    const raw = 'Here: [{"near":" a ","text":" 3 points ","box":[-1,0.1,0.5,2]}] done';
    expect(parseReadings(raw)).toEqual([{ near: 'a', text: '3 points', box: [0, 0.1, 0.5, 1] }]);
  });
  it('cuts a reading to the most a card may quote', () => {
    const [r] = parseReadings(JSON.stringify([{ near: '', text: 'a'.repeat(READING_MAX + 50), box: [0, 0, 1, 1] }]));
    expect(r?.text).toHaveLength(READING_MAX);
  });
  it.each([
    ['no brackets', 'nothing'],
    ['brackets backwards', '] ['],
    ['not JSON', '[oops]'],
    ['an object', '{"a":1}'],
  ])('answers nothing for %s', (_n, raw) => {
    expect(parseReadings(raw)).toEqual([]);
  });
  it.each([
    ['not an object', '1'],
    ['null', 'null'],
    ['no near', '{"text":"a","box":[0,0,1,1]}'],
    ['no text', '{"near":"","box":[0,0,1,1]}'],
    ['box not a list', '{"near":"","text":"a","box":5}'],
    ['box of 3', '{"near":"","text":"a","box":[0,0,1]}'],
    ['box of 5', '{"near":"","text":"a","box":[0,0,1,1,1]}'],
    ['box with a string', '{"near":"","text":"a","box":[0,0,"1",1]}'],
    ['box with infinity', '{"near":"","text":"a","box":[0,0,1e999,1]}'],
    ['empty words', '{"near":"","text":"  ","box":[0,0,1,1]}'],
    ['zero width', '{"near":"","text":"a","box":[0.5,0,0.5,1]}'],
    ['zero height', '{"near":"","text":"a","box":[0,0.5,1,0.5]}'],
    ['inverted', '{"near":"","text":"a","box":[0.6,0,0.5,1]}'],
  ])('drops an item with %s', (_n, item) => {
    expect(parseReadings(`[${item}]`)).toEqual([]);
  });
});

describe('PDFJS_ASSETS', () => {
  it('points pdf.js at its JPEG 2000 decoder and standard fonts, without which such pictures draw blank', () => {
    expect(existsSync(join(PDFJS_ASSETS.wasmUrl, 'openjpeg.wasm'))).toBe(true);
    expect(existsSync(join(PDFJS_ASSETS.standardFontDataUrl, 'FoxitFixed.pfb'))).toBe(true);
    expect(PDFJS_ASSETS.wasmUrl.endsWith('/')).toBe(true);
    expect(PDFJS_ASSETS.standardFontDataUrl.endsWith('/')).toBe(true);
  });
});

describe('readingsFrom', () => {
  it('keeps the valid readings of a list and gives none for anything else', () => {
    expect(readingsFrom([{ near: 'a', text: 'b', box: [0, 0, 1, 1] }, { text: 'no box' }])).toEqual([
      { near: 'a', text: 'b', box: [0, 0, 1, 1] },
    ]);
    expect(readingsFrom({ near: 'a' })).toEqual([]);
  });
});

describe('readingsFile', () => {
  const one = { near: 'a', text: '2 points', box: [0.1, 0.1, 0.2, 0.2] };
  it('gives each page its readings', () => {
    expect(readingsFile(JSON.stringify({ 2: [one], 3: [] }), 3)).toEqual(
      new Map([
        [2, [one]],
        [3, []],
      ]),
    );
  });
  it.each([
    ['a list', '[]', 'object of page numbers'],
    ['null', 'null', 'object of page numbers'],
    ['a page past the book', JSON.stringify({ 4: [one] }), 'page 4 is not a page of this 3-page book'],
    ['page 0', JSON.stringify({ 0: [one] }), 'page 0 is not'],
    ['a page that is not a number', JSON.stringify({ two: [one] }), 'page two is not'],
    ['readings that are not a list', JSON.stringify({ 1: one }), "page 1's readings are not a list"],
    ['a reading with no box', JSON.stringify({ 1: [one, { near: 'a', text: 'b' }] }), 'page 1 has a reading'],
  ])('refuses %s', (_, raw, message) => {
    expect(() => readingsFile(raw, 3)).toThrow(message);
  });
});

describe('overlap and snapBox', () => {
  it('measures shared area over covered area', () => {
    expect(overlap(unit, unit)).toBe(1);
    expect(overlap(unit, [2, 2, 3, 3])).toBe(0);
    expect(overlap(unit, [0, 0, 1, 0.2])).toBe(0.2);
    expect(overlap(unit, [1, 0, 2, 1])).toBe(0);
    expect(overlap(unit, [0, 1, 1, 2])).toBe(0);
  });
  it('takes the picture when the boxes partly agree', () => {
    const picture: Box = [0, 0, 1, 0.3];
    expect(snapBox(unit, [picture])).toBe(picture);
  });
  it('takes the picture at exactly the lower bound', () => {
    const picture: Box = [0, 0, 1, 0.2];
    expect(snapBox(unit, [picture])).toBe(picture);
  });
  it('keeps the model box when it agrees well, barely meets, or there is no picture', () => {
    expect(snapBox(unit, [[0, 0, 1, 0.9]])).toBe(unit);
    expect(snapBox(unit, [[0, 0, 1, 0.19]])).toBe(unit);
    expect(snapBox(unit, [[0, 0, 1, 0.4001]])).toBe(unit);
    expect(snapBox(unit, [])).toBe(unit);
    expect(snapBox(unit, [[5, 5, 6, 6]])).toBe(unit);
  });
  it('chooses the picture it overlaps the most', () => {
    const near: Box = [0, 0, 1, 0.35];
    expect(snapBox(unit, [[0, 0, 1, 0.25], near])).toBe(near);
    expect(snapBox(unit, [near, [0, 0, 1, 0.25]])).toBe(near);
  });
});

describe('pictureBoxes', () => {
  const op = (fn: number, args: unknown = null) => ({ fn, args });
  const ops = (list: { fn: number; args: unknown }[]) => ({
    fnArray: list.map((o) => o.fn),
    argsArray: list.map((o) => o.args),
  });

  it('places a picture from the bottom-left origin as fractions from the top-left', () => {
    const boxes = pictureBoxes(
      ops([op(OPS.save), op(OPS.transform, [100, 0, 0, 50, 20, 300]), op(OPS.paintImageXObject), op(OPS.restore)]),
      400,
      600,
    );
    expect(boxes).toEqual([[0.05, 1 - 350 / 600, 0.3, 1 - 300 / 600]]);
  });
  it('forgets a transform after restore', () => {
    const boxes = pictureBoxes(
      ops([
        op(OPS.save),
        op(OPS.transform, [10, 0, 0, 10, 100, 100]),
        op(OPS.restore),
        op(OPS.paintInlineImageXObject),
      ]),
      400,
      600,
    );
    expect(boxes).toEqual([[0, 1 - 1 / 600, 1 / 400, 1]]);
  });
  it('keeps a restore with nothing saved harmless and handles mask images and skewed transforms', () => {
    const boxes = pictureBoxes(
      ops([op(OPS.restore), op(OPS.transform, [0, 20, -20, 0, 100, 100]), op(OPS.paintImageMaskXObject)]),
      400,
      600,
    );
    expect(boxes).toHaveLength(1);
    expect(boxes[0]?.[0]).toBeCloseTo(0.2);
    expect(boxes[0]?.[2]).toBeCloseTo(0.25);
  });
  it('multiplies nested transforms', () => {
    const boxes = pictureBoxes(
      ops([
        op(OPS.transform, [2, 0, 0, 2, 10, 10]),
        op(OPS.transform, [10, 0, 0, 10, 5, 5]),
        op(OPS.paintImageXObject),
      ]),
      400,
      600,
    );
    // inner then outer: width 20, origin (2*5+10, 2*5+10)
    expect(boxes[0]?.[0]).toBeCloseTo(20 / 400);
    expect(boxes[0]?.[2]).toBeCloseTo(40 / 400);
  });
  it('leaves out a background and a picture outside the page', () => {
    const big = ops([op(OPS.transform, [400, 0, 0, 300, 0, 0]), op(OPS.paintImageXObject)]);
    expect(pictureBoxes(big, 400, 600)).toEqual([]);
    for (const t of [
      [10, 0, 0, 10, -5, 5],
      [10, 0, 0, 10, 5, -5],
      [10, 0, 0, 10, 395, 5],
      [10, 0, 0, 10, 5, 595],
    ]) {
      expect(pictureBoxes(ops([op(OPS.transform, t), op(OPS.paintImageXObject)]), 400, 600)).toEqual([]);
    }
  });
  it('keeps a picture that fills just under the background share and drops one just over', () => {
    const share = (w: number, h: number) =>
      pictureBoxes(ops([op(OPS.transform, [w, 0, 0, h, 0, 0]), op(OPS.paintImageXObject)]), 100, 100).length;
    expect(share(34, 35)).toBe(1);
    expect(share(35, 35)).toBe(0);
  });
  it('ignores other operations', () => {
    expect(pictureBoxes(ops([op(OPS.fill)]), 400, 600)).toEqual([]);
  });
});

describe('plain', () => {
  it('makes quotes and dashes plain and drops what the font cannot draw', () => {
    expect(plain('‘a’ “b” c–d—e ★ ü')).toBe('\'a\' "b" c-d-e  ');
  });
});

describe('layout', () => {
  it('writes one stretched line when it fits the box', () => {
    const { size, lines } = layout('3 points', 100, 10, wide);
    expect(size).toBe(10);
    expect(lines).toEqual([{ text: '3 points', stretch: 100 / wide('3 points', 10) }]);
  });
  it('splits a long reading into as many lines as the box is tall, ending each but the last in a space', () => {
    const text = 'one two three four five six seven eight nine ten eleven twelve';
    const { size, lines } = layout(text, 40, 40, wide);
    expect(lines.length).toBeGreaterThan(1);
    expect(size).toBe(40 / lines.length);
    lines.slice(0, -1).forEach((l) => expect(l.text.endsWith(' ')).toBe(true));
    expect(lines.at(-1)?.text.endsWith(' ')).toBe(false);
    expect(
      lines
        .map((l) => l.text)
        .join('')
        .split(/\s+/)
        .filter(Boolean),
    ).toEqual(text.split(' '));
    lines.forEach((l) => expect(l.stretch).toBeCloseTo(40 / wide(l.text, size)));
  });
  it('never makes more than forty lines', () => {
    const { lines } = layout('word '.repeat(300), 1, 1000, wide);
    expect(lines.length).toBeLessThanOrEqual(40);
  });
  it('gives no lines for no words', () => {
    expect(layout('   ', 10, 10, wide).lines).toEqual([]);
  });
});

describe('writeReadings', () => {
  it('adds the words as text pdf.js finds', async () => {
    const out = await writeReadings(
      await samplePdf(1),
      new Map([[1, [reading('Mountain 0 1 3 7', [0.1, 0.4, 0.6, 0.5])]]]),
    );
    const first = await textOf(out, 1);
    expect(first).toContain('Mountain 0 1 3 7');
    expect(first).toContain('Page 1 rules');
  });
  it('leaves the other pages as they were and skips pages with no words', async () => {
    const bytes = await samplePdf(3);
    const out = await writeReadings(
      bytes,
      new Map([
        [1, [reading('Mountain 0 1 3 7', [0.1, 0.4, 0.6, 0.5])]],
        [3, []],
      ]),
    );
    expect(await textOf(out, 2)).toBe(await textOf(bytes, 2));
    expect(await textOf(out, 3)).toBe(await textOf(bytes, 3));
    expect((await PDFDocument.load(out)).getPageCount()).toBe(3);
  });
  it('writes the text invisibly', async () => {
    const out = await writeReadings(await samplePdf(1), new Map([[1, [reading('hidden')]]]));
    const pdf = await getDocument({ data: out.slice(), verbosity: 0 }).promise;
    const { fnArray, argsArray } = await (await pdf.getPage(1)).getOperatorList();
    const at = fnArray.indexOf(OPS.setTextRenderingMode);
    expect(at).toBeGreaterThan(-1);
    expect(argsArray[at]).toEqual([3]);
  });
});

describe('readPage', () => {
  it('asks with the page text and snaps each box to a picture', async () => {
    const ask = vi.fn(() => Promise.resolve('[{"near":"n","text":"7 points","box":[0,0,1,0.3]}]'));
    const picture: Box = [0, 0, 1, 0.09];
    const found = await readPage(ask, new Uint8Array([1]), 'page words', [picture]);
    expect(found).toEqual([{ near: 'n', text: '7 points', box: picture }]);
    expect(ask).toHaveBeenCalledWith(new Uint8Array([1]), askFor('page words'));
    expect(askFor('page words')).toContain('<text>\npage words\n</text>');
  });
});

describe('snapAll', () => {
  it('snaps every box and keeps the words', () => {
    const picture: Box = [0, 0, 1, 0.09];
    expect(snapAll([reading('a', [0, 0, 1, 0.3]), reading('b', [0.5, 0.5, 0.6, 0.6])], [picture])).toEqual([
      reading('a', picture),
      reading('b', [0.5, 0.5, 0.6, 0.6]),
    ]);
  });
});

describe('commandOf', () => {
  it.each([
    [['a.pdf', 'out'], { mode: 'ask', file: 'a.pdf', out: 'out', range: undefined }],
    [['a.pdf', 'out', '2-4'], { mode: 'ask', file: 'a.pdf', out: 'out', range: '2-4' }],
    [['a.pdf', 'out', '--pages'], { mode: 'pages', file: 'a.pdf', out: 'out', range: undefined }],
    [['--pages', 'a.pdf', 'out', '3'], { mode: 'pages', file: 'a.pdf', out: 'out', range: '3' }],
    [['a.pdf', 'out', '--readings', 'r.json'], { mode: 'readings', file: 'a.pdf', out: 'out', readings: 'r.json' }],
  ])('reads %j', (args, command) => {
    expect(commandOf(args)).toEqual(command);
  });
  it.each([
    [[], 'name the PDF'],
    [['a.pdf'], 'name the PDF'],
    [['a.pdf', 'out', '1', 'extra'], 'name the PDF'],
    [['a.pdf', 'out', '--readings'], 'name the readings file'],
    [['a.pdf', 'out', '2', '--readings', 'r.json'], 'no page range'],
    [['a.pdf', 'out', '--pages', '--readings', 'r.json'], 'no --pages'],
    [['a.pdf', 'out', '--page'], '--page is not an option'],
  ])('refuses %j', (args, message) => {
    expect(() => commandOf(args)).toThrow(message);
  });
});

describe('claudeAsk', () => {
  it('sends the picture and request to Claude and joins the text blocks', async () => {
    const create = vi.fn(() =>
      Promise.resolve({
        content: [{ type: 'text', text: 'a' }, { type: 'tool_use' }, { type: 'text', text: 'b' }],
      }),
    );
    const answer = await claudeAsk({ messages: { create } } as never)(new Uint8Array([1, 2, 3]), 'ask');
    expect(answer).toBe('ab');
    expect(create).toHaveBeenCalledWith({
      model: 'claude-sonnet-5-6',
      max_tokens: 16_000,
      output_config: { effort: 'medium' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AQID' } },
            { type: 'text', text: 'ask' },
          ],
        },
      ],
    });
  });
});

describe('pagesOf', () => {
  it.each([
    [undefined, 4, [1, 2, 3, 4]],
    ['2-3', 4, [2, 3]],
    ['3', 4, [3]],
    ['0-2', 4, [1, 2]],
    ['3-99', 4, [3, 4]],
    ['5', 4, []],
    ['3-2', 4, []],
  ])('range %s of %i pages', (range, total, pages) => {
    expect(pagesOf(range, total)).toEqual(pages);
  });
});

describe('run', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = '';
  });

  it('writes the new PDF, the readings and a picture of each page read, skipping a page with no pictures', async () => {
    dir = await mkdtemp(join(tmpdir(), 'read-pictures-'));
    const file = join(dir, 'book.pdf');
    await writeFile(file, await samplePdf(3, [2]));
    const ask = vi.fn<Ask>(() =>
      Promise.resolve('[{"near":"Page","text":"Icon means 5 points","box":[0.5,0.5,0.9,0.6]}]'),
    );
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await run(file, join(dir, 'out'), '1-2', ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[1]).toContain('Page 2 rules');
    expect(log).toHaveBeenCalledWith('book p1: no pictures');
    expect(log).toHaveBeenCalledWith('book p2: 1 readings');
    log.mockRestore();
    const out = new Uint8Array(await readFile(join(dir, 'out', 'book.pdf')));
    expect(await textOf(out, 2)).toContain('Icon means 5 points');
    expect(await textOf(out, 1)).not.toContain('Icon');
    expect(JSON.parse(await readFile(join(dir, 'out', 'book.readings.json'), 'utf8'))).toEqual({
      '2': [{ near: 'Page', text: 'Icon means 5 points', box: [0.5, 0.5, 0.9, 0.6] }],
    });
    const png = await readFile(join(dir, 'out', 'book-p2.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });

  it('writes each page with pictures and its request for reading elsewhere', async () => {
    dir = await mkdtemp(join(tmpdir(), 'read-pictures-'));
    const file = join(dir, 'book.pdf');
    await writeFile(file, await samplePdf(3, [1, 3]));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await writePages(file, join(dir, 'out'), undefined);
    expect(log).toHaveBeenCalledWith('book: 2 of 3 pages have pictures');
    log.mockRestore();
    const pages = JSON.parse(await readFile(join(dir, 'out', 'book.pages.json'), 'utf8')) as Record<
      string,
      { prompt: string; pictures: Box[] }
    >;
    expect(Object.keys(pages)).toEqual(['1', '3']);
    expect(pages['3']?.prompt).toBe(askFor('Page 3 rules'));
    const [picture] = pages['3']?.pictures ?? [];
    picture?.forEach((v, i) => expect(v).toBeCloseTo(samplePicture[i] ?? -1));
    const png = await readFile(join(dir, 'out', 'book-p3.page.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    await expect(readFile(join(dir, 'out', 'book-p2.page.png'))).rejects.toThrow();
  });

  it('writes the PDF from readings made elsewhere, snapping each box to its picture', async () => {
    dir = await mkdtemp(join(tmpdir(), 'read-pictures-'));
    const file = join(dir, 'book.pdf');
    await writeFile(file, await samplePdf(3, [3]));
    const given = join(dir, 'given.json');
    const loose: Box = [0.05, 0.04, 0.42, 0.25];
    await writeFile(given, JSON.stringify({ 3: [{ near: 'Page', text: 'Icon means 5 points', box: loose }], 1: [] }));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await runFromReadings(file, join(dir, 'out'), given);
    expect(log.mock.calls).toEqual([['book p1: 0 readings'], ['book p3: 1 readings']]);
    log.mockRestore();
    const out = new Uint8Array(await readFile(join(dir, 'out', 'book.pdf')));
    expect(await textOf(out, 3)).toContain('Icon means 5 points');
    expect(await textOf(out, 1)).not.toContain('Icon');
    const written = JSON.parse(await readFile(join(dir, 'out', 'book.readings.json'), 'utf8')) as Record<
      string,
      Reading[]
    >;
    const box = written['3']?.[0]?.box ?? [];
    expect(overlap(loose, samplePicture)).toBeGreaterThanOrEqual(0.2);
    box.forEach((v, i) => expect(v).toBeCloseTo(samplePicture[i] ?? -1));
    const png = await readFile(join(dir, 'out', 'book-p3.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });

  it('refuses a readings file that names a page past the book, writing nothing', async () => {
    dir = await mkdtemp(join(tmpdir(), 'read-pictures-'));
    const file = join(dir, 'book.pdf');
    await writeFile(file, await samplePdf(1));
    const given = join(dir, 'given.json');
    await writeFile(given, JSON.stringify({ 2: [] }));
    await expect(runFromReadings(file, join(dir, 'out'), given)).rejects.toThrow('page 2 is not');
    await expect(readFile(join(dir, 'out', 'book.pdf'))).rejects.toThrow();
  });
});
