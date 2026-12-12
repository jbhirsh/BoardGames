// The rules assistant's text: a rulebook PDF's words, extracted with unpdf
// (or, for an image-only PDF, OCR'd with tesseract.js by ./ocr-pdfs.mjs), each
// page headed `[Page N]`. The text lives in the database's `rulebook_text`
// table (#384): scripts/index-files.ts reads each PDF from Vercel Blob, takes
// its text from here, checks it (./rules-text-quality.mjs) and writes it.
// This file's own command extracts a folder of PDFs to .txt files, to see
// what a rulebook's text will be before it is uploaded:
//
//   npm run rules-text -- <pdf folder> <text folder>
//
// Give a newly added scan an OCR text layer first (npm run rules-text-layer,
// ./add-text-layer.mjs), so it is searchable in the reader too: it turns a
// sideways scan upright and reads a folded sheet's columns one at a time,
// which is what keeps a scan's OCR from garbling (Cranium's did, once, and
// was typed out by hand). A scan whose OCR is still too noisy to answer from
// (the Monster Box sheets) carries a hand transcription as text pages after
// its scanned ones, so this reads the transcription and never OCRs over it;
// the Dominion books end with typed pages
// of what they print only as pictures, card costs and coin amounts.
// ./rules-text-quality.mjs fails a text below a words-per-page or
// dictionary-word floor, above a stray-letter ceiling, or sharing most of
// its text with another.
//
// It runs only when executed directly; the tests import its functions.
import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { extractText } from 'unpdf';

// A page with real text runs to hundreds of characters; an image-only scan
// gives next to none. The test is the whole PDF's text against this much per
// page (an average across its pages, not each page on its own), so a one-page
// house-rules sheet of a few hundred characters isn't mistaken for a scan and
// sent to OCR.
const MIN_CHARS_PER_PAGE = 200;

// Each page opens with "[Page N]" (its page in the PDF, as #page=N opens it),
// so the rules assistant can cite where a rule is: api/_lib/rulesAssistant.ts
// asks for "(p. N)" and the chat links it to that page.
const pageMarker = (n) => `[Page ${n}]\n`;
export const withPageMarkers = (pages) => pages.map((t, i) => pageMarker(i + 1) + t).join('\n\n');

// Rio Grande's Dominion books picture whole cards, and each picture carries
// its print-file slug ("treasure_2nd02.indd 68 7/12/21 12:43 AM") and art
// credit ("Illustration: Ryan Laukat © 2021 Rio Grande Games"): a fifth of
// the base book's words, and nothing a rules question needs. A slug can run
// into the next line's text ("...12:43 AMHand"), so it is cut from the start
// of a line and the rest kept, unless the rest is a scrap of another date.
const PRINT_SLUG = /^[\w ]+\.indd \d+[a-z]* \d{1,2}\/\d{1,2}\/\d{2} \d{1,2}:\d{2} [AP]M/;
const ART_CREDIT = /^Illustration: [\p{L} .'-]+ © ?\d{4} Rio Grande Games$/u;
export const withoutCardPrint = (text) =>
  text
    .split('\n')
    .flatMap((line) => {
      if (ART_CREDIT.test(line)) return [];
      if (!PRINT_SLUG.test(line)) return [line];
      const rest = line.replace(PRINT_SLUG, '').trim();
      return /^[\d/: ]*$/.test(rest) ? [] : [rest];
    })
    .join('\n');

/**
 * A PDF's text with its pages marked, and whether it has enough to answer
 * from: false for a scan (next to none), which is left to OCR. Throws when
 * unpdf can't read the PDF.
 */
export async function extractPdfText(bytes) {
  const result = await extractText(new Uint8Array(bytes));
  const pages = (Array.isArray(result.text) ? result.text : [result.text]).map(withoutCardPrint);
  return {
    text: withPageMarkers(pages),
    enough: pages.join('\n\n').trim().length >= MIN_CHARS_PER_PAGE * result.totalPages,
  };
}

/**
 * Extracts one PDF in `rulesDir` to its .txt in `outputDir`, returning
 * whether it did: false when it has too little text (a scan) or unpdf can't
 * read it, which leaves it to OCR.
 */
export async function extractFile(file, { rulesDir, outputDir }) {
  const outName = basename(file, '.pdf') + '.txt';

  try {
    const { text, enough } = await extractPdfText(await readFile(join(rulesDir, file)));
    if (enough) {
      await writeFile(join(outputDir, outName), text);
      console.log(`${file} -> ${outName} (${Buffer.byteLength(text)} bytes)`);
      return true;
    }
    console.log(`${file} -> ${text.trim().length} chars, needs OCR`);
  } catch (err) {
    console.error(`${file} -> error: ${err.message}`);
  }
  return false;
}

/** OCRs `files` (names in `rulesDir`) in a child process, apart from unpdf's pdf.js: ./ocr-pdfs.mjs, which writes their .txt to `outputDir`. */
const ocrInChild = (files, { rulesDir, outputDir }) =>
  execFileSync('node', [join(import.meta.dirname, 'ocr-pdfs.mjs'), rulesDir, outputDir, ...files], {
    stdio: 'inherit',
  });

/**
 * A rulebook's text from its bytes: extracted, or OCR'd when it is a scan or
 * unpdf can't read it. `ocr` is OCR's seam (it may be async), by default the child process.
 * Throws when even OCR gives nothing.
 */
export async function rulesTextOf(bytes, key, ocr = ocrInChild) {
  try {
    const { text, enough } = await extractPdfText(bytes);
    if (enough) return text;
  } catch {
    // Left to OCR, as extractFile leaves it.
  }
  const dir = await mkdtemp(join(tmpdir(), 'ocr-'));
  try {
    await writeFile(join(dir, `${key}.pdf`), bytes);
    await ocr([`${key}.pdf`], { rulesDir: dir, outputDir: dir });
    return await readFile(join(dir, `${key}.txt`), 'utf8');
  } catch (err) {
    throw new Error(`${key}: no text in the PDF and OCR gave none (${err.message})`, { cause: err });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Extracts every PDF in `rulesDir`, then hands the ones with no text to
 * `ocr` (by default ./ocr-pdfs.mjs, which reads `rulesDir` and writes
 * `outputDir`).
 */
export async function run({ rulesDir, outputDir, ocr = ocrInChild }) {
  await mkdir(outputDir, { recursive: true });

  const files = (await readdir(rulesDir)).filter((f) => f.endsWith('.pdf'));
  console.log(`Found ${files.length} PDF file(s) in ${rulesDir}`);

  // Step 1: try unpdf text extraction for every file.
  const needsOcr = [];
  for (const file of files) {
    if (!(await extractFile(file, { rulesDir, outputDir }))) needsOcr.push(file);
  }

  // Step 2: OCR the rest.
  if (needsOcr.length > 0) {
    console.log(`\nRunning OCR on ${needsOcr.length} file(s)...`);
    ocr(needsOcr, { rulesDir, outputDir });
  }

  console.log('Done.');
}

if (import.meta.main) {
  const [rulesDir, outputDir] = process.argv.slice(2);
  if (!rulesDir || !outputDir) throw new Error('usage: npm run rules-text -- <pdf folder> <text folder>');
  await run({ rulesDir: resolve(rulesDir), outputDir: resolve(outputDir) });
}
