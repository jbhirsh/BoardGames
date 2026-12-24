// The rules assistant's text: a rulebook PDF's words (unpdf; image-only via
// OCR, ./ocr-pdfs.mjs), pages headed `[Page N]`. scripts/index-files.ts checks
// it (./rules-text-quality.ts) and stores it in `rulebook_text` (#384). Give a
// new scan a text layer first (npm run rules-text-layer), so the reader can
// search it too.
//
//   npm run rules-text -- <pdf folder> <text folder>
//
// Runs only when executed; tests import its functions.
import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { extractText } from 'unpdf';

// Real pages have hundreds of characters, scans almost none. The PDF's
// average is tested. So a short one-page sheet isn't taken for a scan.
const MIN_CHARS_PER_PAGE = 200;

// Pages open with "[Page N]" (as #page=N), so the assistant
// (rulesAssistant.ts) can cite "(p. N)" links.
const pageMarker = (n) => `[Page ${n}]\n`;
export const withPageMarkers = (pages) => pages.map((t, i) => pageMarker(i + 1) + t).join('\n\n');

// Rio Grande's Dominion books carry card print slugs and art credits, useless
// for rules. A slug can run into text ("...12:43 AMHand"): keep the rest unless
// it's a date scrap. Those books end with typed card costs and coins.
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
 * A PDF's page-marked text, and whether it's enough (false for scans, left
 * to OCR). Throws if unreadable.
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
 * Extracts one PDF to .txt. False for scans or unreadable PDFs, left to
 * OCR.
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
 * Extracts every PDF, sending textless ones to `ocr` (default
 * ./ocr-pdfs.mjs).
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
