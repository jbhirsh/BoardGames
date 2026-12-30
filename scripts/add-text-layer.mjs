// Gives scanned rulebooks a text layer: OCRs each page and writes invisible words over them, as a "searchable PDF"
// does. Only PDFs with no text are touched, so reruns change nothing. Page images stay.
//
//   npm run rules-text-layer -- <folder>                  # every PDF in the folder with no text
//   npm run rules-text-layer -- <folder> suspicion.pdf    # just these
//
// The folder holds copies from Blob (#384); upload results with `npm run upload-files -- --replace`. Runs only when
// executed; tests import its functions.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createWorker } from 'tesseract.js';
// pdf.js's legacy build, the one it supports in Node (the app's needs a
// browser). Developer machine only. One pdf.js does everything: two copies
// in one process (unpdf, pdf-to-img) collide.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  PDFDocument,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
} from 'pdf-lib';

// Long-side pixels per page: small pages (One Night's, 342pt wide) need this
// for tesseract.
const TARGET_PX = 3000;
// Even tall fold-outs (612 by 1700pt) get this many pixels per point (about
// 290 dpi), or tesseract fails.
const MIN_SCALE = 4;
// Below this, a "word" is usually a smudge or a bit of artwork.
const MIN_CONFIDENCE = 40;
// Textured backgrounds read as scattered letters. In lines under
// LINE_CONFIDENCE, only words this sure are kept.
const LINE_CONFIDENCE = 40;
const SURE = 70;
// Helvetica's cap height as a share of its size: turns a line's height above
// its baseline into a font size.
const CAP_HEIGHT = 0.72;

const open = (bytes) => getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;

/** Whether any page of the PDF has text in it. */
async function hasText(bytes) {
  const doc = await open(bytes);
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    if (items.some((item) => item.str?.trim())) return true;
  }
  return false;
}

/** A page drawn as a PNG, at the given scale, for tesseract to read. */
async function renderPage(page, viewport, canvasFactory) {
  const { canvas } = canvasFactory.create(viewport.width, viewport.height);
  await page.render({ canvas, viewport }).promise;
  return { canvas, png: canvas.toBuffer('image/png') };
}

/**
 * Pixel ranges tesseract reads one at a time, so columns don't interleave.
 * `cuts` are page-width fractions where columns end; none reads the whole
 * page.
 */
export function strips(width, cuts = []) {
  const edges = [0, ...cuts.map((c) => Math.round(c * width)), width];
  return edges.slice(0, -1).map((x, k) => [x, edges[k + 1]]);
}

// Gutters are sought in this many slices between the margins, at least
// GUTTER_BINS wide.
const BINS = 200;
const MARGIN = 0.2;
const GUTTER_BINS = 2;
// A gutter's words are at most this share of a typical slice's: e.g. a
// page-wide heading.
const GUTTER_SHARE = 0.15;
// A column is at least this wide and wordy, so table cells and margin notes
// don't count.
const COLUMN_WIDTH = 0.2;
const COLUMN_WORDS = 30;

/**
 * Column ends, as `strips` cuts: mid-points of near-empty vertical bands with
 * a column of words either side. Only cuts some line crosses are kept, else
 * tesseract already split them.
 */
export function gutters(lines, width) {
  const words = lines.flatMap((l) => l.words).filter((w) => w.confidence >= 60 && /[\p{L}\p{N}]/u.test(w.text));
  const cover = new Array(BINS).fill(0);
  for (const { bbox } of words) {
    const from = Math.max(0, Math.floor((bbox.x0 / width) * BINS));
    const to = Math.min(BINS, Math.ceil((bbox.x1 / width) * BINS));
    for (let b = from; b < to; b++) cover[b]++;
  }
  const filled = cover.filter((n) => n > 0).sort((a, b) => a - b);
  const limit = (filled[Math.floor(filled.length / 2)] ?? 0) * GUTTER_SHARE;
  const bands = [];
  let start = null;
  for (let b = Math.round(MARGIN * BINS); b <= Math.round((1 - MARGIN) * BINS); b++) {
    const clear = b < Math.round((1 - MARGIN) * BINS) && cover[b] <= limit;
    if (clear) start ??= b;
    else if (start !== null) {
      if (b - start >= GUTTER_BINS) bands.push({ size: b - start, cut: (start + b) / 2 / BINS });
      start = null;
    }
  }
  const centre = (w) => (w.bbox.x0 + w.bbox.x1) / 2;
  const column = ([x0, x1]) =>
    x1 - x0 >= COLUMN_WIDTH * width && words.filter((w) => centre(w) >= x0 && centre(w) < x1).length >= COLUMN_WORDS;
  let cuts = [];
  for (const { cut } of bands.sort((a, b) => b.size - a.size)) {
    const next = [...cuts, cut].sort((a, b) => a - b);
    if (strips(width, next).every(column)) cuts = next;
  }
  const across = (l, x) => l.words.some((w) => centre(w) < x) && l.words.some((w) => centre(w) > x);
  return cuts.filter((c) => lines.some((l) => across(l, c * width)));
}

/** The columns between x0 and x1 of a rendered page, as a PNG. */
function strip(canvasFactory, canvas, x0, x1) {
  const { canvas: out, context } = canvasFactory.create(x1 - x0, canvas.height);
  context.drawImage(canvas, x0, 0, x1 - x0, canvas.height, 0, 0, x1 - x0, canvas.height);
  return out.toBuffer('image/png');
}

/**
 * Writes icon words into OCR's lines, as OCR misses them and search and chat
 * would lose them. `found` is `{ text: '[Health]', x0, x1, y0, y1 }` in page
 * fractions. Words read over an icon are dropped; a lineless icon gets its
 * own line. Changes `lines`.
 */
export function withIcons(lines, found = [], viewport) {
  for (const icon of found) {
    const x0 = icon.x0 * viewport.width;
    const x1 = icon.x1 * viewport.width;
    const y0 = icon.y0 * viewport.height;
    const y1 = icon.y1 * viewport.height;
    const middle = (y0 + y1) / 2;
    const word = { text: icon.text, padded: true, confidence: 100, bbox: { x0, x1 } };
    const line = lines.find((l) => l.bbox.y0 <= middle && middle <= l.bbox.y1);
    if (!line) {
      const bbox = { x0, y0, x1, y1 };
      const below = lines.findIndex((l) => l.bbox.y0 > y0);
      lines.splice(below < 0 ? lines.length : below, 0, { bbox, baseline: { x0, y0: y1, x1, y1 }, words: [word] });
      continue;
    }
    const centre = (w) => (w.bbox.x0 + w.bbox.x1) / 2;
    const words = line.words.filter((w) => !(centre(w) > x0 && centre(w) < x1));
    const at = words.findIndex((w) => centre(w) > (x0 + x1) / 2);
    words.splice(at < 0 ? words.length : at, 0, word);
    line.words = words;
  }
}

const squash = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The word added after the `length` words matched from `at`, as wide as the last of them. */
function placeAfter(line, at, length, text) {
  const last = line.words[at + length - 1].bbox;
  const bbox = { x0: last.x1, x1: last.x1 + (last.x1 - last.x0) };
  line.words.splice(at + length, 0, { text, padded: true, confidence: 100, bbox });
}

/** A heading added as a line of its own above `line`, over the word at `first`. */
function placeHeading(lines, line, first, text) {
  const height = line.baseline.y0 - line.bbox.y0;
  // A heading already above this line moves up, keeping two
  // headings in order.
  const above = lines[lines.indexOf(line) - 1];
  if (above?.inserted) {
    for (const b of [above.bbox, above.baseline]) {
      b.y0 -= height * 1.3;
      b.y1 -= height * 1.3;
    }
  }
  const y1 = line.bbox.y0 - height * 0.3;
  const bbox = { x0: first.x0, y0: y1 - height, x1: first.x0 + (line.bbox.x1 - line.bbox.x0) / 4, y1 };
  const word = { text, padded: true, confidence: 100, bbox: { x0: bbox.x0, x1: bbox.x1 } };
  const heading = { bbox, baseline: { x0: bbox.x0, y0: y1, x1: bbox.x1, y1 }, words: [word], inserted: true };
  lines.splice(lines.indexOf(line), 0, heading);
}

/** Whether `fix` found its anchor in a line, where it is then placed. */
function place(lines, fix) {
  const anchor = (fix.after ?? fix.before).split(/\s+/).map(squash);
  for (const line of lines) {
    const have = line.words.map((w) => squash(w.text));
    const at = have.findIndex((_, i) => anchor.every((a, k) => have[i + k] === a));
    if (at < 0) continue;
    if (fix.after !== undefined) placeAfter(line, at, anchor.length, fix.text);
    else placeHeading(lines, line, line.words[at].bbox, fix.text);
    return true;
  }
  return false;
}

/**
 * Adds words OCR missed, placed
 * `{ after: 'place the game 6 lord', text: 'VOLDEMORT' }`. Headings use
 * `{ before: 'as in box', text: 'OBJECT' }`. Anchors must match within one
 * line; unmatched ones are returned. Changes `lines`.
 */
export function withFixes(lines, fixes = []) {
  return fixes.filter((fix) => !place(lines, fix));
}

/** A line read in a strip, moved back to where it is on the page. */
export function shifted(line, dx) {
  const move = (b) => ({ ...b, x0: b.x0 + dx, x1: b.x1 + dx });
  return {
    ...line,
    bbox: move(line.bbox),
    baseline: move(line.baseline),
    words: line.words.map((w) => ({ ...w, bbox: move(w.bbox) })),
  };
}

/** The word with any character Helvetica's encoding can't write dropped. */
function encodable(font, word) {
  return [...word]
    .filter((ch) => {
      try {
        font.encodeText(ch);
        return true;
      } catch {
        return false;
      }
    })
    .join('');
}

// A page whose print reads upright has this many real words; fewer, and the
// other three turns are tried.
const ENOUGH_WORDS = 40;
// A turn must find this many times as many words; pictures yield false
// words in any direction.
const BETTER_BY = 2;

/** Words that look read, not noise: three letters or more, confidently. */
function readWords(data) {
  return data.blocks
    .flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    .filter((w) => w.confidence >= 70 && w.text.replace(/[^\p{L}]/gu, '').length >= 3).length;
}

/**
 * Clockwise degrees to turn `source` upright: 0 unless another turn finds
 * clearly more words. Only low-word pages try other turns.
 */
export async function uprightTurn(worker, source, scale, canvasFactory) {
  const wordsAt = async (turn) => {
    const viewport = source.getViewport({ scale, rotation: (source.rotate + turn) % 360 });
    const { png } = await renderPage(source, viewport, canvasFactory);
    return readWords((await worker.recognize(png, {}, { blocks: true })).data);
  };
  const upright = await wordsAt(0);
  if (upright >= ENOUGH_WORDS) return 0;
  let best = { turn: 0, words: upright };
  for (const turn of [90, 180, 270]) {
    const words = await wordsAt(turn);
    if (words > best.words) best = { turn, words };
  }
  return best.words >= BETTER_BY * Math.max(upright, 10) ? best.turn : 0;
}

/** Where a line's baseline sits at x, in image pixels. */
export function baselineAt(line, x) {
  const { x0, y0, x1, y1 } = line.baseline;
  return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** The lines of one page as drawn, read whole or in the columns it has. */
async function pageLines({ worker, doc, file }, page, viewport, cuts) {
  const full = await renderPage(page.source, viewport, doc.canvasFactory);
  const read = async (image) => {
    const { data } = await worker.recognize(image, {}, { blocks: true });
    return data.blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  };
  let lines = cuts?.length ? [] : await read(full.png);
  if (!cuts) {
    cuts = gutters(lines, viewport.width);
    if (cuts.length > 0) {
      lines = [];
      console.log(`${file}: page ${page.number} read in columns, cut at ${cuts.join(', ')}`);
    }
  }
  if (cuts.length === 0) return lines;
  for (const [x0, x1] of strips(viewport.width, cuts)) {
    const image = strip(doc.canvasFactory, full.canvas, x0, x1);
    for (const line of await read(image)) lines.push(shifted(line, x0));
  }
  return lines;
}

/** Whether a word was read well enough to write, given its line's confidence. */
const trusted = (line, word, text) =>
  word.confidence >= MIN_CONFIDENCE &&
  /[\p{L}\p{N}]/u.test(text) &&
  !(line.confidence < LINE_CONFIDENCE && word.confidence < SURE);

/** The operators writing one word where it is printed, or none when it has no size there. */
function wordOps({ font, key, toPdf }, line, word, text) {
  const lineHeight = baselineAt(line, line.bbox.x0) - line.bbox.y0;
  const { x0, x1 } = word.bbox;
  // The baseline's ends and line height, in PDF space; rotated pages
  // aren't along x and y.
  const [sx, sy] = toPdf(x0, baselineAt(line, x0));
  const [ex, ey] = toPdf(x1, baselineAt(line, x1));
  const [tx, ty] = toPdf(x0, baselineAt(line, x0) - lineHeight);
  const along = Math.hypot(ex - sx, ey - sy);
  const up = Math.hypot(tx - sx, ty - sy);
  if (along === 0 || up === 0) return [];
  const size = up / CAP_HEIGHT;
  // Stretch the text to the word's printed width, so a highlight over
  // it lands on the word.
  const stretch = along / font.widthOfTextAtSize(text, size);
  return [
    setFontAndSize(key, size),
    setTextMatrix(((ex - sx) / along) * stretch, ((ey - sy) / along) * stretch, (tx - sx) / up, (ty - sy) / up, sx, sy),
    showText(font.encodeText(text)),
  ];
}

/** The operators writing every trusted word of `lines` invisibly, and how many words that is. */
function textOps(writing, lines) {
  const ops = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
  let words = 0;
  for (const line of lines) {
    if (baselineAt(line, line.bbox.x0) - line.bbox.y0 <= 0) continue;
    for (const word of line.words) {
      // Hand-added words lack the scan's gaps, so carry spaces to avoid
      // joining neighbors.
      const spoken = encodable(writing.font, word.text.trim());
      const text = word.padded ? ` ${spoken} ` : spoken;
      if (!trusted(line, word, text)) continue;
      const written = wordOps(writing, line, word, text);
      if (written.length === 0) continue;
      ops.push(...written);
      words++;
    }
  }
  ops.push(endText(), popGraphicsState());
  return { ops, words };
}

/** Reads one page and writes its words into it; returns how many. */
async function layPage(reading, page, { columns, icons, fixes }) {
  const { worker, doc, file, font } = reading;
  const { source, number } = page;
  const base = source.getViewport({ scale: 1 });
  const scale = Math.min(6, Math.max(MIN_SCALE, TARGET_PX / Math.max(base.width, base.height)));
  // Scans can sit sideways or upside down (Cranium's folded sheets). Turn
  // upright, so readers and word order match.
  const turn = await uprightTurn(worker, source, scale, doc.canvasFactory);
  if (turn !== 0) {
    page.out.setRotation(degrees((source.rotate + turn) % 360));
    console.log(`${file}: page ${number} turned ${turn} degrees to read upright`);
  }
  // The viewport the page is drawn with, page rotation included, also
  // takes the image's pixels back to PDF points.
  const viewport = source.getViewport({ scale, rotation: (source.rotate + turn) % 360 });
  const toPdf = (x, y) => viewport.convertToPdfPoint(x, y);
  const lines = await pageLines(reading, page, viewport, columns[number]);
  withIcons(lines, icons[number], viewport);
  for (const fix of withFixes(lines, fixes[number]))
    console.log(`${file}: page ${number}: no line to put "${fix.text}" in`);
  const key = page.out.node.newFontDictionary(font.name, font.ref);
  const { ops, words } = textOps({ font, key, toPdf }, lines);
  page.out.pushOperators(...ops);
  return words;
}

/**
 * OCRs `file` with tesseract `worker` and writes invisible text into it,
 * unless it has text.
 */
export async function addTextLayer(file, worker, rulesDir, { columns = {}, icons = {}, fixes = {} } = {}) {
  const path = join(rulesDir, file);
  const bytes = await readFile(path);
  if (await hasText(bytes)) {
    console.log(`${file}: has text, left alone`);
    return;
  }

  const doc = await open(bytes);
  const out = await PDFDocument.load(bytes);
  const font = await out.embedFont(StandardFonts.Helvetica);
  const reading = { worker, doc, file, font };
  let total = 0;

  for (const [i, page] of out.getPages().entries()) {
    const source = await doc.getPage(i + 1);
    const words = await layPage(reading, { out: page, source, number: i + 1 }, { columns, icons, fixes });
    total += words;
    console.log(`${file}: page ${i + 1}/${out.getPageCount()}, ${words} words`);
  }

  await writeFile(path, await out.save());
  const after = await readFile(path);
  console.log(
    `${file}: ${total} words, ${(bytes.length / 1e6).toFixed(2)} MB -> ${(after.length / 1e6).toFixed(2)} MB, text now ${(await hasText(after)) ? 'found' : 'MISSING'}`,
  );
}

/** Adds a text layer to each of `args` (names in `rulesDir`), or to every PDF there if none are given. */
export async function run(args, rulesDir, columns = {}, icons = {}, fixes = {}) {
  const files = args.length > 0 ? args : (await readdir(rulesDir)).filter((f) => f.endsWith('.pdf')).sort();

  const worker = await createWorker('eng');
  for (const file of files)
    await addTextLayer(file, worker, rulesDir, { columns: columns[file], icons: icons[file], fixes: fixes[file] });
  await worker.terminate();
}

// Check results with `npm run rules-text -- <folder> <text folder>`. `--columns`,
// `--icons` and `--words` take JSON files, by file and page:
//
//     { "cranium.pdf": { "1": [0.3, 0.57, 0.78], "2": [0.43] } }
//     {"file.pdf": {"1": [{ "text": "[Health]", "x0": 0.5, "x1": 0.55, "y0": 0.2, "y1": 0.22 }]}}
//     {"file.pdf": {"1": [{ "after": "place the", "text": "big" }, { "before": "as in box", "text": "OBJECT" }]}}
if (import.meta.main) {
  const [folder, ...rest] = process.argv.slice(2);
  if (!folder) throw new Error('name the folder holding the PDFs: npm run rules-text-layer -- <folder> [file.pdf ...]');
  // --columns <json file>: { "file.pdf": { "<page>": [cut fractions] } }
  const at = rest.indexOf('--columns');
  const columns = at >= 0 ? JSON.parse(await readFile(rest[at + 1], 'utf8')) : {};
  // --icons <json file>: { "file.pdf": { "<page>": [{ text, x0, x1, y0, y1 }] } }
  const withAt = rest.indexOf('--icons');
  const icons = withAt >= 0 ? JSON.parse(await readFile(rest[withAt + 1], 'utf8')) : {};
  // --words <json file>: { "file.pdf": { "<page>": [{ after | before, text }] } }
  const wordsAt = rest.indexOf('--words');
  const fixes = wordsAt >= 0 ? JSON.parse(await readFile(rest[wordsAt + 1], 'utf8')) : {};
  const flags = [at, withAt, wordsAt].filter((k) => k >= 0);
  await run(flags.length > 0 ? rest.slice(0, Math.min(...flags)) : rest, resolve(folder), columns, icons, fixes);
}
