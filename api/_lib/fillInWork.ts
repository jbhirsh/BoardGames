// A fill-in run's work (#391, #503), by deps for testing: find, publish after Approve, and
// Suggest more. Each answers a WorkResult; refusals are outcomes, not throws.
// Imports only what plain Node loads.

import { contentHash } from './blobFiles.ts';
import { oneLine } from './oneLine.ts';
import { pick, SOURCE_WORDS, type Review } from './rulebookFind.ts';
import { findRulebook, type FindDeps } from './rulebookSearch.ts';
import { isPdf } from './rulebookPreview.ts';

export type JobKey = 'find' | 'preview' | 'publish' | 'tools';

/** What one job of a run came to. */
export interface JobResult {
  name: JobKey;
  state: 'succeeded' | 'failed';
  /** The line the box shows, one line. */
  summary: string;
}

/** A run's jobs, and for a found rulebook, the review and PDF path. */
export interface WorkResult {
  jobs: JobResult[];
  review?: Review;
  pdfPath?: string;
}

/** A job's line, kept to one. */
export const job = (name: JobKey, state: JobResult['state'], line: string): JobResult => ({
  name,
  state,
  summary: oneLine(line) ?? 'No result',
});

/** Where the previewed PDFs wait, and the way to read and delete them. */
export interface PdfStore {
  write: (path: string, bytes: Uint8Array) => Promise<void>;
  read: (path: string) => Promise<Uint8Array>;
  remove: (path: string) => Promise<void>;
}

/** Where a game's previewed PDF waits in Blob: apart from every path the files' scripts read (`rules/`, `site/rules/`, `art/`). */
const reviewPdfPath = (game: string, nonce: string) => `fill-in/${game}/${nonce}.pdf`;

export interface FindWorkDeps extends FindDeps {
  fetchPdf: (url: string) => Promise<Uint8Array>;
  pdfs: PdfStore;
  /** A new unguessable name for a PDF's path. */
  nonce: () => string;
}

/** The search for a game's rulebook, then the download of its pick. */
export async function findWork(deps: FindWorkDeps, id: string): Promise<WorkResult> {
  const found = await findRulebook(deps, id);
  const jobs = [job('find', 'succeeded', found.line)];
  const best = found.found ? pick(found.candidates) : null;
  if (best === null) return { jobs };
  let bytes: Uint8Array;
  try {
    bytes = await deps.fetchPdf(best.url);
  } catch {
    return { jobs: [...jobs, job('preview', 'succeeded', `No preview: ${best.host} wouldn't give the PDF.`)] };
  }
  if (!isPdf(bytes)) {
    return { jobs: [...jobs, job('preview', 'succeeded', `No preview: what ${best.host} gave isn't a PDF.`)] };
  }
  const pdfPath = reviewPdfPath(id, deps.nonce());
  await deps.pdfs.write(pdfPath, bytes);
  const review: Review = {
    game: id,
    pick: best,
    runnersUp: found.candidates.slice(1),
    sourceWords: SOURCE_WORDS[best.source],
    size: bytes.length,
    hash: contentHash(bytes),
  };
  return { jobs: [...jobs, job('preview', 'succeeded', `Ready to review: ${best.host}`)], review, pdfPath };
}
