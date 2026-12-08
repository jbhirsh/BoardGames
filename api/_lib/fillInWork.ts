// What a fill-in run does in the site's function (#391, #503), each part by
// its deps, so it is tested with fakes: a search and its preview (find), the
// publish after Approve, and the tools job (Suggest more). Each answers a
// WorkResult: what each job came to (the line the box shows) and, for a
// search, the review that waits for the owner and the PDF in Blob it is about.
// A refusal is an outcome, not a throw; api/_resolvers/fillIn.ts catches the
// rest.
//
// Imports only what Node loads as it stands (siblings by their `.ts` names).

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

/** What a run came to: its jobs, and for a search that found a rulebook, the review and where its PDF waits. */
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
