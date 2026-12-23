// Reads what a rulebook prints only as pictures (point icons, tables on art,
// numbers on cards) and writes it into the PDF as invisible text over each
// picture (#615). Generate and the rules chat read a PDF's text layer, which
// lacks those values, so cards miss them or guess; with the words in the PDF,
// the reader's highlight, search and annotation treat them like any other text.
//
// For each page: the page is drawn as an image and sent to Claude beside the
// page's own text, which is asked for the facts the pictures show that the text
// lacks, each with a box around its picture. A box is snapped to the nearest
// picture the PDF itself holds when the model's box only half agrees with it.
// The words are then written as invisible text filling that box: split into as
// many lines as the box is tall, each stretched to the box's width, so a
// highlight of the whole reading covers the whole picture. Each line ends in a
// space, as a viewer that joins lines without one would run the words together.
// The page looks the same afterwards. A reading Claude could not read is not
// written (it is told to leave it out, never to guess).
//
//   npm run read-pictures -- <rulebook.pdf> <out folder> [first-last]
//
// writes `<out folder>/<name>.pdf`, the readings as JSON, and each page with its
// boxes drawn on it, to look at before the PDF replaces anything. A page with no
// picture but its background is not read, as it has nothing to read.
//
// The readings can also be made elsewhere, as in a Claude session on the
// owner's subscription rather than on the API key, in two steps:
//
//   npm run read-pictures -- <rulebook.pdf> <out folder> [first-last] --pages
//
// writes each page that has pictures as `<name>-p<n>.page.png`, and
// `<name>.pages.json` with each page's request (the same text the API is sent)
// and its pictures' boxes, for whoever reads them; then
//
//   npm run read-pictures -- <rulebook.pdf> <out folder> --readings <file.json>
//
// writes the PDF from a file shaped as `<name>.readings.json` is (each page's
// number and its readings), with the same checks, box snapping and pictures of
// the boxes as the API's readings get.
//
// It runs only when executed directly; the tests import its functions.

import Anthropic from '@anthropic-ai/sdk';
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import {
  PDFDocument,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  type PDFOperator,
} from 'pdf-lib';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * Where pdf.js finds its decoders and the standard fonts, which a page needs
 * drawn: without them a JPEG 2000 picture (common in rulebooks) or a font the
 * PDF doesn't embed draws blank, and the reader sees nothing to read there.
 * The site passes the same two for the reader (src/pdfjs/documents.ts).
 */
const PDFJS = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
export const PDFJS_ASSETS = {
  wasmUrl: `${join(PDFJS, 'wasm')}/`,
  standardFontDataUrl: `${join(PDFJS, 'standard_fonts')}/`,
} as const;

/** A rectangle as fractions of the page, from its top-left corner: [x0, y0, x1, y1]. */
export type Box = readonly [number, number, number, number];

/** One fact the pictures of a page show, and where. */
export interface Reading {
  /** A few words of the page's text it sits beside. */
  near: string;
  /** What the picture says, in words. */
  text: string;
  box: Box;
}

/** The longest a reading may be: a card quotes at most 300 characters. */
export const READING_MAX = 300;

/** How much of the model's box and a picture must overlap for the picture to replace it, and how much is already agreement. */
export const SNAP_MIN = 0.2;
export const SNAP_MAX = 0.4;

/** A picture larger than this share of the page is its background, not a picture. */
const BACKGROUND_SHARE = 0.12;

/** Most lines one reading is split into, so a tall narrow box does not make hundreds. */
const LINES_MAX = 40;

/** The model: a smaller one skipped tables and numbers in some pages (a deal table by player count), which a bigger one reads. */
const MODEL = 'claude-sonnet-5-6';

/** The scale a page is drawn at for the model: small print is lost at less. */
const RENDER_SCALE = 3;

const ASK = `This is one page of a board game rulebook next to the text extracted from it. The text leaves out what is printed only as pictures: icons, symbols, numbers on tables or art, point values.
Answer with ONLY a JSON array. Each item is one fact the pictures show that the text lacks: {"near": "<a few words of the text it sits beside>", "text": "<what the picture says, in words, at most ${READING_MAX} characters>", "box": [x0, y0, x1, y1]} where box is a tight rectangle around that picture as fractions of the image (0 to 1, from the top-left corner).
Tables and charts come first: give every row and column value (each player count's numbers, each colour's or card's value, each cost); a table too long for one item is several items of one row or a few rows each, all with the table's box, and each item says what the numbers are for. Then icons with numbers. Name an icon by what it is; give every number you can read; leave out what you cannot read; leave out logos, titles, decoration, the look of components and anything that does not change how the game is played or scored; never repeat the text; never guess: if you cannot read a digit clearly, leave that value out, and never write a number you did not read.`;

/** The request's text for a page whose own text is `pageText`. */
export const askFor = (pageText: string): string => `${ASK}\n\n<text>\n${pageText}\n</text>`;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** The readings in a model's answer: those with words, a box and nothing past the page; anything else in the answer is ignored. */
export function parseReadings(raw: string): Reading[] {
  const from = raw.indexOf('[');
  const to = raw.lastIndexOf(']');
  if (from === -1 || to < from) return [];
  try {
    return readingsFrom(JSON.parse(raw.slice(from, to + 1)));
  } catch {
    return [];
  }
}

/** The readings in a list as the model answers it: those with words, a box and nothing past the page. */
export function readingsFrom(items: unknown): Reading[] {
  if (!Array.isArray(items)) return [];
  const found: Reading[] = [];
  for (const item of items as unknown[]) {
    const reading = readingOf(item);
    if (reading) found.push(reading);
  }
  return found;
}

function readingOf(item: unknown): Reading | null {
  if (typeof item !== 'object' || item === null) return null;
  const { near, text, box } = item as Record<string, unknown>;
  if (typeof near !== 'string' || typeof text !== 'string' || !Array.isArray(box) || box.length !== 4) return null;
  const nums = box as unknown[];
  if (!nums.every(isNumber)) return null;
  const [x0, y0, x1, y1] = nums.map(clamp) as [number, number, number, number];
  const words = text.trim();
  if (words === '' || x1 <= x0 || y1 <= y0) return null;
  return { near: near.trim(), text: words.slice(0, READING_MAX), box: [x0, y0, x1, y1] };
}

/** How much two boxes overlap, as the area they share over the area they cover together (0 to 1). */
export function overlap(a: Box, b: Box): number {
  const across = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const down = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (across <= 0 || down <= 0) return 0;
  const shared = across * down;
  return shared / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - shared);
}

/**
 * The box a reading is written in: the picture of the PDF that overlaps the
 * model's box the most when the two only partly agree (SNAP_MIN up to SNAP_MAX),
 * else the model's own. Two that agree well keep the model's tighter box, and
 * ones that barely meet are not the same picture.
 */
export function snapBox(box: Box, pictures: readonly Box[]): Box {
  let best: Box | null = null;
  let most = 0;
  for (const picture of pictures) {
    const share = overlap(box, picture);
    if (share > most) {
      most = share;
      best = picture;
    }
  }
  return best !== null && most >= SNAP_MIN && most < SNAP_MAX ? best : box;
}

/** What pdf.js gives for a page's drawing operations. */
export interface Operations {
  fnArray: readonly number[];
  argsArray: readonly unknown[];
}

type Matrix = readonly [number, number, number, number, number, number];

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

/** The pictures drawn on a page (not its background), as boxes in fractions of the page: pdf.js's coordinates start at the bottom left. */
export function pictureBoxes(ops: Operations, width: number, height: number): Box[] {
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: Matrix[] = [];
  const boxes: Box[] = [];
  ops.fnArray.forEach((fn, i) => {
    if (fn === OPS.save) saved.push(ctm);
    else if (fn === OPS.restore) ctm = saved.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = multiply(ops.argsArray[i] as Matrix, ctm);
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject) {
      const xs = [ctm[4], ctm[4] + ctm[0] + ctm[2]];
      const ys = [ctm[5], ctm[5] + ctm[1] + ctm[3]];
      const box: Box = [
        Math.min(...xs) / width,
        1 - Math.max(...ys) / height,
        Math.max(...xs) / width,
        1 - Math.min(...ys) / height,
      ];
      const inside = box[0] >= 0 && box[1] >= 0 && box[2] <= 1 && box[3] <= 1;
      if (inside && (box[2] - box[0]) * (box[3] - box[1]) < BACKGROUND_SHARE) boxes.push(box);
    }
  });
  return boxes;
}

/** What the standard font can draw: plain ASCII, with quotes and dashes made plain. */
export const plain = (text: string): string =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7e]/g, '');

/** One line of a reading and how far to stretch it across the box. */
export interface Line {
  text: string;
  /** The horizontal scale that makes the line as wide as the box. */
  stretch: number;
}

/**
 * A reading split into as many lines as its box is tall, each as tall as the
 * box over their number and stretched to its width. `widthOf(text, size)` is the
 * font's width of a string. Every line but the last ends in a space.
 */
export function layout(
  text: string,
  boxWidth: number,
  boxHeight: number,
  widthOf: (text: string, size: number) => number,
): { size: number; lines: Line[] } {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const whole = widthOf(words.join(' '), 1);
  let count = 1;
  while (count < LINES_MAX && Math.ceil((whole * (boxHeight / count)) / boxWidth) > count) count++;
  const size = boxHeight / count;
  const per = whole / count;
  const lines: string[] = Array.from({ length: count }, () => '');
  let at = 0;
  let used = 0;
  for (const word of words) {
    const length = widthOf(`${word} `, 1);
    if (at < count - 1 && used + length / 2 > per * (at + 1)) at++;
    lines[at] = lines[at] === '' ? word : `${lines[at]} ${word}`;
    used += length;
  }
  const filled = lines.filter((line) => line !== '');
  return {
    size,
    lines: filled.map((line, i) => {
      const shown = i === filled.length - 1 ? line : `${line} `;
      return { text: shown, stretch: boxWidth / widthOf(shown, size) };
    }),
  };
}

/** The PDF with each page's readings written in as invisible text. A page number counts from 1. */
export async function writeReadings(
  bytes: Uint8Array,
  byPage: ReadonlyMap<number, readonly Reading[]>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [number, readings] of byPage) {
    if (readings.length === 0) continue;
    const page = doc.getPage(number - 1);
    const { width, height } = page.getSize();
    const key = page.node.newFontDictionary(font.name, font.ref);
    const ops: PDFOperator[] = [beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
    for (const { text, box } of readings) {
      const x = box[0] * width;
      const top = height - box[1] * height;
      const { size, lines } = layout(text, (box[2] - box[0]) * width, (box[3] - box[1]) * height, (t, s) =>
        font.widthOfTextAtSize(t, s),
      );
      lines.forEach((line, i) => {
        ops.push(
          setFontAndSize(key, size),
          setTextMatrix(line.stretch, 0, 0, 1, x, top - size * 0.85 - i * size),
          showText(font.encodeText(line.text)),
        );
      });
    }
    ops.push(endText());
    page.pushOperators(pushGraphicsState(), ...ops, popGraphicsState());
  }
  return doc.save();
}

/** Sends a page's picture and the request, and answers the model's text. */
export type Ask = (png: Uint8Array, prompt: string) => Promise<string>;

/** The readings of one page: the model's, each box snapped to the PDF's own pictures. */
export async function readPage(
  ask: Ask,
  png: Uint8Array,
  pageText: string,
  pictures: readonly Box[],
): Promise<Reading[]> {
  return snapAll(parseReadings(await ask(png, askFor(pageText))), pictures);
}

/** Each reading's box snapped to the PDF's own pictures. */
export const snapAll = (readings: readonly Reading[], pictures: readonly Box[]): Reading[] =>
  readings.map((reading) => ({ ...reading, box: snapBox(reading.box, pictures) }));

/** The request to Claude with a page's image, as `Ask`. */
export function claudeAsk(client: Anthropic): Ask {
  return async (png, prompt) => {
    const reply = await client.messages.create({
      model: MODEL,
      // Room for Sonnet's thinking, which counts toward the limit, and the readings.
      max_tokens: 16_000,
      output_config: { effort: 'medium' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: 'image/png', data: Buffer.from(png).toString('base64') },
            },
            { type: 'text', text: prompt },
          ],
        },
      ],
    });
    return reply.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
  };
}

/** The pages `first-last` (or one number) names, within a book of `total` pages. */
export function pagesOf(range: string | undefined, total: number): number[] {
  const [a, b] = (range ?? `1-${total}`).split('-').map(Number);
  const first = Math.max(1, a ?? 1);
  const last = Math.min(total, b ?? first);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
}

/**
 * The readings file of `--readings`, by page: each key a page number of a book
 * of `total` pages, each value a list as the model answers it. A page outside
 * the book, or a value that is not a list, is refused rather than skipped, so a
 * slip in the file never writes a PDF with a page's readings missing.
 */
export function readingsFile(raw: string, total: number): Map<number, Reading[]> {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error('the readings file is an object of page numbers to lists of readings');
  const byPage = new Map<number, Reading[]>();
  for (const [key, items] of Object.entries(parsed as Record<string, unknown>)) {
    const number = Number(key);
    if (!Number.isInteger(number) || number < 1 || number > total)
      throw new Error(`page ${key} is not a page of this ${total}-page book`);
    if (!Array.isArray(items)) throw new Error(`page ${key}'s readings are not a list`);
    const readings = readingsFrom(items);
    if (readings.length < items.length) throw new Error(`page ${key} has a reading with no words or no box`);
    byPage.set(number, readings);
  }
  return byPage;
}

type Doc = Awaited<ReturnType<typeof getDocument>['promise']>;

/** A page drawn at the model's scale, with its own text and its pictures' boxes. */
async function pageOf(doc: Doc, number: number) {
  const page = await doc.getPage(number);
  const view = page.getViewport({ scale: 1 });
  const text = (await page.getTextContent()).items
    .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
    .join('');
  const pictures = pictureBoxes(await page.getOperatorList(), view.width, view.height);
  const draw = async () => {
    const scaled = page.getViewport({ scale: RENDER_SCALE });
    const canvas = createCanvas(Math.ceil(scaled.width), Math.ceil(scaled.height));
    await page.render({ canvas: canvas as never, viewport: scaled }).promise;
    return canvas;
  };
  return { text, pictures, draw };
}

/** The page with each reading's box drawn on it, to look at before the PDF replaces anything. */
function boxed(canvas: Canvas, readings: readonly Reading[]): Buffer {
  const context = canvas.getContext('2d');
  context.lineWidth = 4;
  context.strokeStyle = 'red';
  for (const { box } of readings) {
    context.strokeRect(
      box[0] * canvas.width,
      box[1] * canvas.height,
      (box[2] - box[0]) * canvas.width,
      (box[3] - box[1]) * canvas.height,
    );
  }
  return canvas.toBuffer('image/png');
}

async function open(file: string, out: string) {
  const bytes = new Uint8Array(await readFile(file));
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0, ...PDFJS_ASSETS }).promise;
  await mkdir(out, { recursive: true });
  return { bytes, doc, name: basename(file, '.pdf') };
}

/** Writes the new PDF and its readings as JSON into `out`. */
async function finish(bytes: Uint8Array, out: string, name: string, byPage: ReadonlyMap<number, readonly Reading[]>) {
  await writeFile(join(out, `${name}.pdf`), await writeReadings(bytes, byPage));
  await writeFile(join(out, `${name}.readings.json`), JSON.stringify(Object.fromEntries(byPage), null, 2));
}

/** Reads the pages of one PDF that have pictures and writes the new PDF, its readings, and each page read with its boxes drawn, into `out`. */
export async function run(file: string, out: string, range: string | undefined, ask: Ask): Promise<void> {
  const { bytes, doc, name } = await open(file, out);
  const byPage = new Map<number, Reading[]>();
  for (const number of pagesOf(range, doc.numPages)) {
    const { text, pictures, draw } = await pageOf(doc, number);
    if (pictures.length === 0) {
      console.log(`${name} p${number}: no pictures`);
      continue;
    }
    const canvas = await draw();
    const readings = await readPage(ask, canvas.toBuffer('image/png'), text, pictures);
    byPage.set(number, readings);
    await writeFile(join(out, `${name}-p${number}.png`), boxed(canvas, readings));
    console.log(`${name} p${number}: ${readings.length} readings`);
  }
  await finish(bytes, out, name, byPage);
}

/** What `--pages` writes for one page: the request and the boxes of the PDF's own pictures. */
export interface PageToRead {
  prompt: string;
  pictures: Box[];
}

/** Writes each page of one PDF that has pictures, and `<name>.pages.json` with each one's request and pictures, into `out`, for reading elsewhere. */
export async function writePages(file: string, out: string, range: string | undefined): Promise<void> {
  const { doc, name } = await open(file, out);
  const pages: Record<number, PageToRead> = {};
  for (const number of pagesOf(range, doc.numPages)) {
    const { text, pictures, draw } = await pageOf(doc, number);
    if (pictures.length === 0) continue;
    await writeFile(join(out, `${name}-p${number}.page.png`), (await draw()).toBuffer('image/png'));
    pages[number] = { prompt: askFor(text), pictures };
  }
  await writeFile(join(out, `${name}.pages.json`), JSON.stringify(pages, null, 2));
  console.log(`${name}: ${Object.keys(pages).length} of ${doc.numPages} pages have pictures`);
}

/** Writes the new PDF from readings made elsewhere, each box snapped to the page's pictures, its readings, and each page read with its boxes drawn, into `out`. */
export async function runFromReadings(file: string, out: string, readings: string): Promise<void> {
  const { bytes, doc, name } = await open(file, out);
  const given = readingsFile(await readFile(readings, 'utf8'), doc.numPages);
  const byPage = new Map<number, Reading[]>();
  for (const [number, found] of [...given].sort(([a], [b]) => a - b)) {
    const { pictures, draw } = await pageOf(doc, number);
    const snapped = snapAll(found, pictures);
    byPage.set(number, snapped);
    await writeFile(join(out, `${name}-p${number}.png`), boxed(await draw(), snapped));
    console.log(`${name} p${number}: ${snapped.length} readings`);
  }
  await finish(bytes, out, name, byPage);
}

/** What the command line asks for. */
export type Command =
  | { mode: 'ask' | 'pages'; file: string; out: string; range: string | undefined }
  | { mode: 'readings'; file: string; out: string; readings: string };

const USAGE =
  'npm run read-pictures -- <rulebook.pdf> <out folder> [first-last] [--pages], or <rulebook.pdf> <out folder> --readings <file.json>';

/** The command line's arguments as a command, or an error that says how to write them. */
export function commandOf(args: readonly string[]): Command {
  const plainArgs: string[] = [];
  let pages = false;
  let readings: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (arg === '--pages') pages = true;
    else if (arg === '--readings') {
      readings = args[++i];
      if (!readings) throw new Error(`name the readings file after --readings: ${USAGE}`);
    } else if (arg.startsWith('--')) throw new Error(`${arg} is not an option: ${USAGE}`);
    else plainArgs.push(arg);
  }
  const [file, out, range, ...rest] = plainArgs;
  if (!file || !out || rest.length > 0) throw new Error(`name the PDF and a folder for the result: ${USAGE}`);
  if (readings !== undefined) {
    if (pages || range !== undefined) throw new Error(`--readings takes no page range and no --pages: ${USAGE}`);
    return { mode: 'readings', file, out, readings };
  }
  return { mode: pages ? 'pages' : 'ask', file, out, range };
}

if (import.meta.main) {
  const command = commandOf(process.argv.slice(2));
  const file = resolve(command.file);
  const out = resolve(command.out);
  if (command.mode === 'readings') await runFromReadings(file, out, resolve(command.readings));
  else if (command.mode === 'pages') await writePages(file, out, command.range);
  else {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    await run(file, out, command.range, claudeAsk(new Anthropic()));
  }
}
