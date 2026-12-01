// The owner's review of the rulebook a fill-in run found (#391): what its
// preview job left (the candidate's source and Claude's judgements, and the
// PDF's first pages), and Approve and Turn down, which settle it.
//
// The run's review is an artifact of the game's latest run (the preview job's
// `rulebook-review`, a JSON and one picture, kept a few days): read through
// the site's GitHub token (api/_lib/github.ts's reviewZip) when the owner opens
// the game, never polled. A run with no review (none found, the artifact
// expired, a later run started) answers `waiting: false`. Everything in it
// came from a model reading web pages, so its text fields are parsed, kept
// plain (rulebookFind.ts) and shown as text; the pictures are re-checked as
// WebPs and sent as data addresses, so the page loads no address of the web's.
//
// Approve starts the run's publish part (the PDF goes in Blob and the
// database, indexed, then the write-up is drafted from it); Turn down starts
// the draft alone, from the description. Each names the run being settled,
// read from the game's own row, and answers like Fill in does: the run now
// going. Both are refused when the review isn't there any more, so one tap
// can't settle what the owner didn't see.

import { eq } from 'drizzle-orm';
import { fillInRuns } from '../_db/schema.js';
import { GithubError } from '../_lib/github.js';
import { reviewFile } from '../_lib/rulebookFind.js';
import { unzip } from '../_lib/zip.js';
import { ApiError } from './errors.js';
import { start, type FillInAnswer, type FillInDeps } from './fillIn.js';
import { collectionGame } from './writeUps.js';

/** What the owner is shown of a found rulebook. */
export interface ReviewAnswer {
  waiting: boolean;
  url: string | null;
  host: string | null;
  publisher: string | null;
  sourceWords: string | null;
  pages: number | null;
  size: number | null;
  /** The PDF's hash, which Approve and Turn down send back to name what the owner saw. */
  hash: string | null;
  checks: { label: string; ok: boolean; note: string }[];
  /** The first pages, each a `data:image/webp;base64,…` address; empty when nothing waits. */
  pictures: string[];
}

const NOTHING: ReviewAnswer = {
  waiting: false,
  url: null,
  host: null,
  publisher: null,
  sourceWords: null,
  pages: null,
  size: null,
  hash: null,
  checks: [],
  pictures: [],
};

/** A WebP file starts RIFF....WEBP. */
const isWebp = (b: Uint8Array) =>
  b.length > 12 &&
  String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' &&
  String.fromCharCode(...b.subarray(8, 12)) === 'WEBP';

/** The most page pictures read: what the preview job draws (scripts/preview-rulebook.ts's PAGES_SHOWN). */
const PAGES_READ = 20;

interface Found {
  runId: number;
  review: ReviewAnswer;
}

/** The review the game's latest run left, or null when it left none. */
async function reviewOf(deps: FillInDeps, id: string): Promise<Found | null> {
  const { github } = deps;
  if (!github) return null;
  const db = await deps.db();
  const game = await collectionGame(db, id);
  const [row] = await db.select().from(fillInRuns).where(eq(fillInRuns.gameId, game.id));
  if (!row || row.runId === null) return null;
  let zip: Uint8Array | null;
  try {
    zip = await github.reviewZip(row.runId);
  } catch (err) {
    const status = err instanceof GithubError ? err.status : null;
    throw new ApiError(
      502,
      `Couldn't read the rulebook's review${status ? ` (GitHub answered ${status})` : ''}.`,
      { code: 'GITHUB_UNAVAILABLE' },
      err,
    );
  }
  const files = zip === null ? null : unzip(zip);
  const json = files?.get('review.json');
  const pictures: Uint8Array[] = [];
  for (let n = 1; n <= PAGES_READ; n++) {
    const page = files?.get(`page-${n}.webp`);
    if (page === undefined) break;
    if (!isWebp(page)) return null;
    pictures.push(page);
  }
  if (!json || pictures.length === 0) return null;
  let parsed: ReturnType<typeof reviewFile.safeParse>;
  try {
    parsed = reviewFile.safeParse(JSON.parse(new TextDecoder().decode(json)));
  } catch {
    return null;
  }
  if (!parsed.success || parsed.data.game !== game.id) return null;
  const { pick, sourceWords, pages, size, hash } = parsed.data;
  return {
    runId: row.runId,
    review: {
      waiting: true,
      url: pick.url,
      host: pick.host,
      publisher: pick.publisher,
      sourceWords,
      pages,
      size,
      hash,
      checks: [
        // The panel (src/components/RulebookReviewPanel.tsx) knows this label: it links the word "Source" to the site.
        // The publisher's own site needs no more than that; any other says what it is and where.
        {
          label: 'Source',
          ok: pick.source !== 'elsewhere',
          note: pick.source === 'publisher-list' ? 'the publisher' : `${sourceWords}, ${pick.host}`,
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
      pictures: pictures.map((p) => `data:image/webp;base64,${Buffer.from(p).toString('base64')}`),
    },
  };
}

/** What the game's latest run found, for the owner to review. */
export async function rulebookReview(deps: FillInDeps, id: unknown): Promise<ReviewAnswer> {
  const game = await collectionGame(await deps.db(), id);
  return (await reviewOf(deps, game.id))?.review ?? NOTHING;
}

async function settle(deps: FillInDeps, id: unknown, hash: string, part: 'publish' | 'draft'): Promise<FillInAnswer> {
  const game = await collectionGame(await deps.db(), id);
  const found = await reviewOf(deps, game.id);
  // The tap names the PDF the owner looked at: a newer search's review is not it.
  if (found === null || found.review.hash !== hash) {
    throw new ApiError(409, `${game.name}'s rulebook review isn't there any more: search again`, {
      code: 'REVIEW_GONE',
    });
  }
  return start(deps, game.id, { part, reviewRun: found.runId });
}

/** Approves the rulebook under review: publishes it, then drafts the write-up from it. */
export const approveRulebook = (deps: FillInDeps, id: unknown, hash: string) => settle(deps, id, hash, 'publish');

/** Turns the rulebook under review down: the write-up is drafted from the description alone. */
export const turnDownRulebook = (deps: FillInDeps, id: unknown, hash: string) => settle(deps, id, hash, 'draft');
