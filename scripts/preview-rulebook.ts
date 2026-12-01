// The fill-in run's rulebook preview (.github/workflows/fill-in.yml, #391):
// fetches the PDF Claude picked (scripts/find-rulebook.ts's first candidate),
// checks it is a PDF within a size cap, and draws its first pages as pictures,
// for the owner to page through in the game's Fill in box before approving it.
//
//   node scripts/preview-rulebook.ts <candidates folder> <review folder>
//
// This is the only code that opens a PDF someone else wrote before the owner
// approves it, so its job holds no secret at all: no token, no key. It writes
// the review folder, which the workflow uploads as a workflow artifact kept a
// few days, never to Blob: `review.json` (the candidates, the pick's source
// and Claude's judgements, its size, hash and page count), `page-1.webp`, `page-2.webp`
// and on (the first PAGES_SHOWN pages) and `rulebook.pdf`. The site reads only `review.json` and the picture
// (api/_lib/github.ts); the publish job (scripts/publish-rulebook.ts) takes
// the PDF from the same artifact, so what is approved is what was previewed.
//
// Outputs: `previewed` (true or false) and `summary`, the job's result line.
// A pick that can't be fetched or isn't a PDF is no preview: the line says
// so, and the run goes on to the write-up without a rulebook.
//
// Imports only what Node loads as it stands.

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pdf } from 'pdf-to-img';
import sharp from 'sharp';
import type { Env } from '../api/_db/connection.ts';
import { contentHash } from '../api/_lib/blobFiles.ts';
import { oneLine } from '../api/_lib/github.ts';
import { httpsHost, pick, SOURCE_WORDS, type Candidate, type Review } from '../api/_lib/rulebookFind.ts';

/** The largest PDF taken: the biggest rulebook the site holds is well under it. */
export const PDF_MAX_BYTES = 40 * 1024 * 1024;
/** How long the download may take; only ends a hang. */
const FETCH_TIMEOUT_MS = 60_000;
/** How many pages are drawn for the owner to turn through, and how wide each is, in pixels. */
export const PAGES_SHOWN = 20;
const PAGE_WIDTH = 480;

/** What the preview reaches outside itself. */
export interface PreviewDeps {
  fetchPdf: (url: string) => Promise<Uint8Array>;
  /** The first pages, drawn, and the PDF's page count, from its bytes. */
  drawPages: (bytes: Uint8Array) => Promise<{ webps: Uint8Array[]; pages: number }>;
}

export interface Previewed {
  ok: boolean;
  line: string;
}

/** `%PDF-` at the start, as every PDF begins. */
export const isPdf = (bytes: Uint8Array): boolean =>
  bytes.length > 5 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';

/** The real fetch: https only, redirects followed to another https address, capped in size and time. */
export async function fetchPdf(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} fetching the PDF`);
  if (httpsHost(res.url) === null) throw new Error('the PDF redirected away from https');
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > PDF_MAX_BYTES) throw new Error('the PDF is larger than the cap');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > PDF_MAX_BYTES) throw new Error('the PDF is larger than the cap');
  return bytes;
}

/** The real renderer: the first PAGES_SHOWN pages drawn and cut to PAGE_WIDTH, as WebP. */
export async function drawPages(bytes: Uint8Array): Promise<{ webps: Uint8Array[]; pages: number }> {
  const doc = await pdf(Buffer.from(bytes), { scale: 1.5 });
  const webps: Uint8Array[] = [];
  for (let n = 1; n <= Math.min(doc.length, PAGES_SHOWN); n++) {
    webps.push(
      await sharp(await doc.getPage(n))
        .resize({ width: PAGE_WIDTH, withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer(),
    );
  }
  return { webps, pages: doc.length };
}

/** Previews the pick of `candidates.json` into `review`; a refusal is an outcome, not a throw. */
export async function previewRulebook(deps: PreviewDeps, candidatesFolder: string, review: string): Promise<Previewed> {
  const found = JSON.parse(readFileSync(join(candidatesFolder, 'candidates.json'), 'utf8')) as {
    game: string;
    candidates: Candidate[];
  };
  const best = pick(found.candidates);
  if (best === null) return { ok: false, line: 'No preview: there was no rulebook to preview.' };
  let bytes: Uint8Array;
  try {
    bytes = await deps.fetchPdf(best.url);
  } catch {
    return { ok: false, line: `No preview: ${best.host} wouldn't give the PDF.` };
  }
  if (!isPdf(bytes)) return { ok: false, line: `No preview: what ${best.host} gave isn't a PDF.` };
  let drawn: { webps: Uint8Array[]; pages: number };
  try {
    drawn = await deps.drawPages(bytes);
  } catch {
    return { ok: false, line: `No preview: the PDF from ${best.host} couldn't be opened.` };
  }
  mkdirSync(review, { recursive: true });
  const body: Review = {
    game: found.game,
    pick: best,
    runnersUp: found.candidates.slice(1),
    sourceWords: SOURCE_WORDS[best.source],
    size: bytes.length,
    hash: contentHash(bytes),
    pages: drawn.pages,
  };
  writeFileSync(join(review, 'review.json'), JSON.stringify(body, null, 2));
  drawn.webps.forEach((webp, i) => writeFileSync(join(review, `page-${i + 1}.webp`), webp));
  writeFileSync(join(review, 'rulebook.pdf'), bytes);
  return { ok: true, line: `Ready to review: ${drawn.pages} pages from ${best.host}` };
}

/** The job: its exit code; a missing preview is not a failure (the run goes on). */
export async function run(env: Env, args: string[], deps: PreviewDeps = { fetchPdf, drawPages }): Promise<number> {
  const [from, to] = args;
  if (args.length !== 2 || from === undefined || to === undefined) {
    console.log('usage: preview-rulebook.ts <candidates folder> <review folder>');
    return 1;
  }
  const result = await previewRulebook(deps, from, to);
  const text = oneLine(result.line) ?? 'No result';
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `previewed=${result.ok}\nsummary=${text}\n`);
  console.log(text);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.env, process.argv.slice(2));
}
