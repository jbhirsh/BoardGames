// The owner's review of the rulebook a fill-in run found (#391, #503): what
// the search left in the game's row (the candidate's source and Claude's
// judgements, and the PDF's address), and Approve and Turn down, which settle
// it. The PDF waits in Blob until then; the owner's browser draws its first
// pages, so the site never opens it before Approve.
//
// The review is read when the owner opens the game, never polled. A run with
// no review (none found, a later run started) answers `waiting: false`.
// Everything in it came from a model reading web pages, so its text fields
// are parsed, kept plain (rulebookFind.ts) and shown as text; the PDF's
// address is built here from the store's own and the row's path, never taken
// from the review.
//
// Approve starts the run's publish part (the PDF goes in the site's store and
// the database, indexed, and nothing more: the write-up is the owner's own
// tap, #456); Turn down only closes the review, by forgetting the run it
// came from. Each names the review being settled, read from the game's own
// row. Both are refused when the review isn't there any more, so one tap
// can't settle what the owner didn't see.

import { eq } from 'drizzle-orm';
import { fillInRuns } from '../_db/schema.js';
import { blobUrl } from '../_lib/blobFiles.js';
import { reviewFile } from '../_lib/rulebookFind.js';
import { ApiError } from './errors.js';
import { forget, start, type FillInAnswer, type FillInDeps } from './fillIn.js';
import { writeUpGame } from './writeUps.js';

/** What the owner is shown of a found rulebook. */
export interface ReviewAnswer {
  waiting: boolean;
  url: string | null;
  host: string | null;
  publisher: string | null;
  sourceWords: string | null;
  size: number | null;
  /** The PDF's hash, which Approve and Turn down send back to name what the owner saw. */
  hash: string | null;
  checks: { label: string; ok: boolean; note: string }[];
  /** Where the browser reads the PDF, to draw its first pages; null when nothing waits. */
  pdfUrl: string | null;
}

const NOTHING: ReviewAnswer = {
  waiting: false,
  url: null,
  host: null,
  publisher: null,
  sourceWords: null,
  size: null,
  hash: null,
  checks: [],
  pdfUrl: null,
};

/** The review the game's latest run left, or null when it left none. */
async function reviewOf(deps: FillInDeps, id: string): Promise<ReviewAnswer | null> {
  if (!deps.work || deps.blobBase === null) return null;
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const [row] = await db.select().from(fillInRuns).where(eq(fillInRuns.gameId, game.id));
  if (!row || row.status !== 'succeeded' || row.review === null || row.pdfPath === null) return null;
  let parsed: ReturnType<typeof reviewFile.safeParse>;
  try {
    parsed = reviewFile.safeParse(JSON.parse(row.review));
  } catch {
    return null;
  }
  if (!parsed.success || parsed.data.game !== game.id) return null;
  const { pick, sourceWords, size, hash } = parsed.data;
  return {
    waiting: true,
    url: pick.url,
    host: pick.host,
    publisher: pick.publisher,
    sourceWords,
    size,
    hash,
    pdfUrl: blobUrl(deps.blobBase, row.pdfPath),
    checks: [
      // The panel (src/components/RulebookReviewPanel.tsx) knows this label: it links the word "Source" to the site.
      // The publisher's own site needs no more than that; any other says what it is and where.
      {
        label: 'Source',
        ok: pick.source !== 'elsewhere',
        note: pick.source === 'publisher-list' ? 'Publisher' : `${sourceWords}, ${pick.host}`,
      },
      { label: 'Right game', ...pick.game },
      ...(pick.unreadable
        ? [
            {
              label: 'Opened by Claude',
              ok: false,
              note: "Claude couldn't open this PDF, so its edition, language and completeness are unchecked: judge them from the pages above.",
            },
          ]
        : [
            { label: 'Right edition', ...pick.edition },
            { label: 'English', ...pick.english },
            { label: 'Full rules', ...pick.complete },
          ]),
    ],
  };
}

/** What the game's latest run found, for the owner to review. */
export async function rulebookReview(deps: FillInDeps, id: unknown): Promise<ReviewAnswer> {
  const game = await writeUpGame(await deps.db(), id);
  return (await reviewOf(deps, game.id)) ?? NOTHING;
}

async function settle(deps: FillInDeps, id: unknown, hash: string, close: boolean): Promise<FillInAnswer> {
  const game = await writeUpGame(await deps.db(), id);
  const found = await reviewOf(deps, game.id);
  // The tap names the PDF the owner looked at: a newer search's review is not it.
  if (found === null || found.hash !== hash) {
    throw new ApiError(409, `${game.name}'s rulebook review isn't there any more: search again`, {
      code: 'REVIEW_GONE',
    });
  }
  return close ? forget(deps, game.id) : start(deps, game.id, { part: 'publish' });
}

/** Approves the rulebook under review: publishes it. */
export const approveRulebook = (deps: FillInDeps, id: unknown, hash: string) => settle(deps, id, hash, false);

/** Turns the rulebook under review down: the review is closed, and the game is as it was. */
export const turnDownRulebook = (deps: FillInDeps, id: unknown, hash: string) => settle(deps, id, hash, true);
