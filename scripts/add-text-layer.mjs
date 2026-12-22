// Scanned rulebooks are pictures of pages: there's no text in them to search,
// select or read aloud. This OCRs each page and writes the words back into the
// PDF as invisible text laid over where they appear, the way a scanner's
// "searchable PDF" does; the page images are left as they are. Only PDFs with
// no text at all are touched, so running it again changes nothing.
//
// A scan that sits sideways or upside down on its page is turned upright
// first (the page's /Rotate is set, so the reader shows it that way and the
// words come out in reading order). A page laid out in columns, such as a
// folded brochure's panels, is read a column at a time, or a line would run
// across them and the words interleave. The columns are found from where the
// words sit (`gutters`); for a page where that is wrong or misses, give
// `--columns <json file>`, which names the cuts as fractions of each page's
// width (`[]` reads the page whole):
//
//   { "cranium.pdf": { "1": [0.3, 0.57, 0.78], "2": [0.43] } }
//
// A sheet that prints some words as icons (the Monster Box sheets' heart,
// lightning bolt and gold token) gets them written in as words, so search and
// the rules chat keep what they mean: `--icons <json file>` lists where each
// icon sits on a page (fractions of its width and height) and the words it
// stands for, as found by matching the icon's picture over the scan:
//
//   { "file.pdf": { "<page>": [{ "text": "[Health]", "x0": 0.5, "x1": 0.55, "y0": 0.2, "y1": 0.22 }] } }
//
// Words OCR can't read (a heading in a stylised face, text drawn on a card
// picture) are put in by hand with `--words <json file>`, each placed after the
// words it follows or, as a heading, above the line that starts with them. The
// page is read at 4x or more, since small print is lost at less:
//
//   { "file.pdf": { "<page>": [{ "after": "place the", "text": "big" }, { "before": "as in box", "text": "OBJECT" }] } }
//
// Look at the result with `npm run rules-text -- <folder> <text folder>`.
//
//   npm run rules-text-layer -- <folder>                  # every PDF in the folder with no text
//   npm run rules-text-layer -- <folder> suspicion.pdf    # just these
//
// The folder holds copies of the rulebooks (the PDFs live in Vercel Blob,
// #384, which keeps them at rules/<key>.pdf): download the one that needs a
// layer, run this on it, then upload the result with `npm run upload-files`
// and its --replace flag, as it changes a file Blob already holds.
//
// It runs only when executed directly; the tests import its functions.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createWorker } from 'tesseract.js';
// pdf.js's legacy build: it is the one pdf.js supports in Node, where it
// sets up a canvas to draw on (the app uses the modern build, which needs a
// browser's). This only runs on a developer's machine; nothing here ships.
// One pdf.js does the rendering, the text check and the coordinates: two
// copies in one process (unpdf's, pdf-to-img's) trip over each other.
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

// Render each page about this many pixels on its long side: small pages (One
// Night's are 342pt wide) need it for tesseract to read their print.
const TARGET_PX = 3000;
// Even a tall sheet (a fold-out, 612pt wide and 1700 tall) is drawn at least
// this many pixels to the point (about 290 dpi), or its print is too small
// for tesseract to read.
const MIN_SCALE = 4;
// Below this, a "word" is usually a smudge or a bit of artwork.
const MIN_CONFIDENCE = 40;
// A textured background (a fabric back cover) is read as lines of scattered
// letters, which tesseract itself has little faith in: in a line under
// LINE_CONFIDENCE, only a word it is this sure of is kept.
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
 * The pixel ranges tesseract reads one at a time. A page laid out in columns
 * (a folded brochure's panels) read whole comes out with a line running
 * across them, so its words interleave and the text can't be searched or
 * quoted. `cuts` are fractions of the page's width where a column ends; none
 * reads the page whole.
 */
export function strips(width, cuts = []) {
  const edges = [0, ...cuts.map((c) => Math.round(c * width)), width];
  return edges.slice(0, -1).map((x, k) => [x, edges[k + 1]]);
}

// A gutter is looked for in this many slices of the page's width, between the
// margins, and is at least GUTTER_BINS wide.
const BINS = 200;
const MARGIN = 0.2;
const GUTTER_BINS = 2;
// A gutter is crossed by at most this share of the words a slice usually is:
// a heading that spans the page.
const GUTTER_SHARE = 0.15;
// A column is at least this share of the page wide and holds this many words,
// so a table's cells or a margin note aren't taken for one.
const COLUMN_WIDTH = 0.2;
const COLUMN_WORDS = 30;

/**
 * Where the columns of a page read whole end, as `strips` cuts: the middle of
 * each upright band that (almost) no word sits on, with a column's worth of
 * words either side. Only a cut that some line read runs across is kept, since
 * without one tesseract already read the columns apart.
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
 * Writes pictures into the words OCR read. A rule sheet prints some words as
 * icons (a heart for Health), which OCR reads as nothing or as stray marks,
 * so the search and the rules chat lose them. `found` lists where each icon
 * sits on the page, as fractions of its width and height, with the words it
 * stands for (`{ text: '[Health]', x0, x1, y0, y1 }`); each goes into the
 * line it sits on, in order, and a word OCR read over the icon is dropped.
 * An icon on no line gets a line of its own. Changes `lines`.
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

/**
 * Puts in the words OCR missed on a page, each placed by the words it follows
 * (`{ after: 'place the game 6 lord', text: 'VOLDEMORT' }`) or, for a heading
 * on a line of its own, by the first words of the line below it (`{ before:
 * 'as in box', text: 'OBJECT' }`). The anchor's words are matched against the
 * words of one line; one that matches no line is returned, so the caller can
 * say so. Changes `lines`.
 */
export function withFixes(lines, fixes = []) {
  const unplaced = [];
  for (const fix of fixes) {
    const anchor = (fix.after ?? fix.before).split(/\s+/).map(squash);
    let placed = false;
    for (const line of lines) {
      const have = line.words.map((w) => squash(w.text));
      const at = have.findIndex((_, i) => anchor.every((a, k) => have[i + k] === a));
      if (at < 0) continue;
      const first = line.words[at].bbox;
      if (fix.after !== undefined) {
        const last = line.words[at + anchor.length - 1].bbox;
        const word = {
          text: fix.text,
          padded: true,
          confidence: 100,
          bbox: { x0: last.x1, x1: last.x1 + (last.x1 - last.x0) },
        };
        line.words.splice(at + anchor.length, 0, word);
      } else {
        const height = line.baseline.y0 - line.bbox.y0;
        // A heading already put above this line moves up to make room, so
        // two for one line keep their order, one above the other.
        const above = lines[lines.indexOf(line) - 1];
        if (above?.inserted) {
          for (const b of [above.bbox, above.baseline]) {
            b.y0 -= height * 1.3;
            b.y1 -= height * 1.3;
          }
        }
        const y1 = line.bbox.y0 - height * 0.3;
        const bbox = { x0: first.x0, y0: y1 - height, x1: first.x0 + (line.bbox.x1 - line.bbox.x0) / 4, y1 };
        const word = { text: fix.text, padded: true, confidence: 100, bbox: { x0: bbox.x0, x1: bbox.x1 } };
        const heading = { bbox, baseline: { x0: bbox.x0, y0: y1, x1: bbox.x1, y1 }, words: [word], inserted: true };
        lines.splice(lines.indexOf(line), 0, heading);
      }
      placed = true;
      break;
    }
    if (!placed) unplaced.push(fix);
  }
  return unplaced;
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
// A turn must find this many times the words of the page as it is, to be
// taken (pictures give a few false words in any direction).
const BETTER_BY = 2;

/** Words that look read, not noise: three letters or more, confidently. */
function readWords(data) {
  return data.blocks
    .flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    .filter((w) => w.confidence >= 70 && w.text.replace(/[^\p{L}]/gu, '').length >= 3).length;
}

/**
 * How far (0, 90, 180 or 270 degrees clockwise) `source` must turn to read
 * upright: 0 unless another turn finds clearly more words. Only a page with
 * few words as it is gets the other turns read, so a page of text costs no
 * extra pass.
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

/**
 * OCRs `file` in `rulesDir` with the tesseract `worker` and writes its words
 * back into it as invisible text, unless it already has text.
 */
export async function addTextLayer(file, worker, rulesDir, columns = {}, icons = {}, fixes = {}) {
  const path = join(rulesDir, file);
  const bytes = await readFile(path);
  if (await hasText(bytes)) {
    console.log(`${file}: has text, left alone`);
    return;
  }

  const doc = await open(bytes);
  const out = await PDFDocument.load(bytes);
  const font = await out.embedFont(StandardFonts.Helvetica);
  let total = 0;

  for (const [i, page] of out.getPages().entries()) {
    const source = await doc.getPage(i + 1);
    const base = source.getViewport({ scale: 1 });
    const scale = Math.min(6, Math.max(MIN_SCALE, TARGET_PX / Math.max(base.width, base.height)));
    // A scan can sit on its page sideways or upside down (Cranium's two
    // folded sheets): turn the page until its print reads upright, so the
    // reader shows it that way and the words found are in its reading order.
    const turn = await uprightTurn(worker, source, scale, doc.canvasFactory);
    if (turn !== 0) {
      page.setRotation(degrees((source.rotate + turn) % 360));
      console.log(`${file}: page ${i + 1} turned ${turn} degrees to read upright`);
    }
    // The viewport the page is drawn with, page rotation included, also
    // takes the image's pixels back to PDF points.
    const viewport = source.getViewport({ scale, rotation: (source.rotate + turn) % 360 });
    const toPdf = (x, y) => viewport.convertToPdfPoint(x, y);
    const full = await renderPage(source, viewport, doc.canvasFactory);
    const read = async (image) => {
      const { data } = await worker.recognize(image, {}, { blocks: true });
      return data.blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
    };
    let cuts = columns[i + 1];
    let lines = cuts?.length ? [] : await read(full.png);
    if (!cuts) {
      cuts = gutters(lines, viewport.width);
      if (cuts.length > 0) {
        lines = [];
        console.log(`${file}: page ${i + 1} read in columns, cut at ${cuts.join(', ')}`);
      }
    }
    if (cuts.length > 0) {
      for (const [x0, x1] of strips(viewport.width, cuts)) {
        const image = strip(doc.canvasFactory, full.canvas, x0, x1);
        for (const line of await read(image)) lines.push(shifted(line, x0));
      }
    }
    withIcons(lines, icons[i + 1], viewport);
    for (const fix of withFixes(lines, fixes[i + 1]))
      console.log(`${file}: page ${i + 1}: no line to put "${fix.text}" in`);
    const key = page.node.newFontDictionary(font.name, font.ref);
    const ops = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
    let words = 0;

    for (const line of lines) {
      const lineHeight = baselineAt(line, line.bbox.x0) - line.bbox.y0;
      if (lineHeight <= 0) continue;
      for (const word of line.words) {
        // A word put in by hand has no gap round it in the scan's own spacing,
        // so it carries its spaces, or the words either side run into it.
        const spoken = encodable(font, word.text.trim());
        const text = word.padded ? ` ${spoken} ` : spoken;
        if (word.confidence < MIN_CONFIDENCE || !/[\p{L}\p{N}]/u.test(text)) continue;
        if (line.confidence < LINE_CONFIDENCE && word.confidence < SURE) continue;
        const { x0, x1 } = word.bbox;
        // The word's baseline, start to end, and the line's height above it,
        // all in PDF space (on a rotated page they don't run along x and y).
        const [sx, sy] = toPdf(x0, baselineAt(line, x0));
        const [ex, ey] = toPdf(x1, baselineAt(line, x1));
        const [tx, ty] = toPdf(x0, baselineAt(line, x0) - lineHeight);
        const along = Math.hypot(ex - sx, ey - sy);
        const up = Math.hypot(tx - sx, ty - sy);
        if (along === 0 || up === 0) continue;
        const size = up / CAP_HEIGHT;
        // Stretch the text to the word's printed width, so a highlight over
        // it lands on the word.
        const stretch = along / font.widthOfTextAtSize(text, size);
        ops.push(
          setFontAndSize(key, size),
          setTextMatrix(
            ((ex - sx) / along) * stretch,
            ((ey - sy) / along) * stretch,
            (tx - sx) / up,
            (ty - sy) / up,
            sx,
            sy,
          ),
          showText(font.encodeText(text)),
        );
        words++;
      }
    }
    ops.push(endText(), popGraphicsState());
    page.pushOperators(...ops);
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
  for (const file of files) await addTextLayer(file, worker, rulesDir, columns[file], icons[file], fixes[file]);
  await worker.terminate();
}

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
