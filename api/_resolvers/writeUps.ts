// A write-up Claude drafts (#391) from rulebooks and description: draft, read, publish, discard;
// owner only, JSON (#456). Drafts live in `write_up_drafts`, never in `games`. No daily cap (the
// owner's decision): the Console's spend cap limits it. Refusals include NOT_LISTED,
// INVALID_WRITE_UP and FORBIDDEN.

import * as Sentry from '@sentry/node';
import { and, eq, inArray } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { writeUpRuleProblems } from '../_db/collectionRules.js';
import { games, writeUpDrafts } from '../_db/schema.js';
import { WRITE_UP_PLACES, saveDraft, sourceOf } from '../_db/writeUpStore.js';
import type { AskBacks, DraftKind } from '../_lib/cardDraft.js';
import { SLUG_RE } from '../_lib/slug.js';
import { sectionsProblem, trimmed, type DraftReply, type Section, type WriteUpSource } from '../_lib/writeUp.js';
import { draftFrom, DraftRefused } from '../_lib/writeUpRun.js';
import { writingNotes } from '../_lib/writingCheck.js';
import { ApiError } from './errors.js';
import { PLACES } from './suggestions.js';

export interface WriteUpDeps {
  db: () => Promise<LibSQLDatabase>;
  /** One draft and its writing checks, on a client the API builds (api/_api.ts). They share `timeoutMs`. */
  draft: (source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>;
  /** A game's cards (api/_lib/cardDraft.ts), on a client the API builds, within `timeoutMs`. */
  draftCards: (
    source: WriteUpSource,
    kinds: readonly DraftKind[],
    timeoutMs: number,
    draft?: string,
    coverage?: string,
  ) => Promise<DraftReply>;
  /** Has Claude say what each card quote backs (cardBacks.ts); without it, quotes aren't held to it. */
  draftBacks?: AskBacks;
  /** The clock, in ms: a draft's time, and the deadline its retry shares. */
  now?: () => number;
  /** Test seam for the time the model gets, its retry included. */
  budgetMs?: number;
}

/** A draft as the owner's sheet reads it: each section with what to check in it. */
export interface DraftAnswer {
  gameId: string;
  /** Claude's one-line description, if within rules; never stored, shown before Save. */
  short?: string | null;
  /** Why there is none, when Claude gave one that was refused. */
  shortNote?: string | null;
  sections: (Section & { unsourced: string[]; tooLong: string[] })[];
  createdAt: number;
}

type GameRow = typeof games.$inferSelect;

/** The game `id`, if on the wishlist, Coming Soon or shelf (#456); removed ones are refused. */
export async function writeUpGame(db: LibSQLDatabase, id: unknown): Promise<GameRow> {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) throw new ApiError(400, 'invalid id');
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) throw new ApiError(404, 'game not found');
  if (game.status === 'removed') {
    throw new ApiError(409, `${game.name} is ${PLACES[game.status]}, so it has no write-up here`, {
      code: 'NOT_LISTED',
    });
  }
  return game;
}

/** The game `id` names, if it is on Coming Soon or the shelf (its tool ideas' places); refused otherwise. */
export async function collectionGame(db: LibSQLDatabase, id: unknown): Promise<GameRow> {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) throw new ApiError(400, 'invalid id');
  const [game] = await db.select().from(games).where(eq(games.id, id));
  if (!game) throw new ApiError(404, 'game not found');
  if (game.status !== 'owned' && game.status !== 'arriving') {
    throw new ApiError(409, `${game.name} is ${PLACES[game.status]}, so it has no write-up here`, {
      code: 'NOT_IN_COLLECTION',
    });
  }
  return game;
}

const answerOf = (row: typeof writeUpDrafts.$inferSelect): DraftAnswer => ({
  gameId: row.gameId,
  sections: row.sections.map((s, i) => ({ ...s, unsourced: row.unsourced[i] ?? [], tooLong: writingNotes(s.body) })),
  createdAt: row.createdAt,
});

/**
 * `err` as a draft refusal's ApiError with code (some reported); others rethrown. Codes include
 * NO_SOURCES, SPEND_LIMIT, MODEL_REFUSED, DRAFT_UNUSABLE and MODEL_TIMEOUT.
 */
export function asApiError(err: unknown): never {
  if (!(err instanceof DraftRefused)) throw err;
  if (err.notice) {
    const { message, tags } = err.notice;
    if (tags) Sentry.captureMessage(message, { level: 'warning', tags });
    else Sentry.captureMessage(message, 'warning');
  }
  throw new ApiError(err.status, err.message, { code: err.code }, err.cause);
}

/** Claude's draft for `source`, each refusal an ApiError with its code. */
async function draftOf(deps: WriteUpDeps, source: WriteUpSource) {
  try {
    return await draftFrom(deps.draft, source, deps);
  } catch (err) {
    return asApiError(err);
  }
}

/** Drafts the game's write-up and saves it, replacing any earlier draft; answers the draft. */
export async function draftWriteUp(deps: WriteUpDeps, id: unknown): Promise<DraftAnswer> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const { sections, unsourced, short, shortNote } = await draftOf(deps, await sourceOf(db, game));
  const row = { gameId: game.id, sections, unsourced, createdAt: (deps.now ?? Date.now)() };
  // The game may have moved or gone while Claude drafted; save only if still listed.
  if (!(await saveDraft(db, row))) throw new ApiError(409, `${game.name} was moved just now: look again`);
  return { ...answerOf(row), short, shortNote };
}

/** The game's saved draft, or null. */
export async function writeUpDraft(deps: Pick<WriteUpDeps, 'db'>, id: unknown): Promise<DraftAnswer | null> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const [row] = await db.select().from(writeUpDrafts).where(eq(writeUpDrafts.gameId, game.id));
  return row ? answerOf(row) : null;
}

/** Publishes the owner's write-up as `detail` once it keeps the section rules, deleting the draft. */
export async function publishWriteUp(
  deps: Pick<WriteUpDeps, 'db'>,
  id: unknown,
  sent: readonly Section[],
): Promise<Section[]> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const sections = trimmed(sent);
  // No sections is allowed here: publishing none clears the game's write-up.
  const problem = writeUpRuleProblems(sections)[0] ?? (sections.length === 0 ? null : sectionsProblem(sections));
  if (problem) throw new ApiError(400, `The write-up can't be published: ${problem}.`, { code: 'INVALID_WRITE_UP' });
  await db.transaction(async (tx) => {
    const written = await tx
      .update(games)
      .set({ detail: sections })
      .where(and(eq(games.id, game.id), inArray(games.status, [...WRITE_UP_PLACES])))
      .returning({ id: games.id });
    if (written.length === 0) throw new ApiError(409, `${game.name} was moved just now: look again`);
    await tx.delete(writeUpDrafts).where(eq(writeUpDrafts.gameId, game.id));
  });
  return sections;
}

/** Deletes the game's draft, if it has one. */
export async function discardWriteUp(deps: Pick<WriteUpDeps, 'db'>, id: unknown): Promise<void> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  await db.delete(writeUpDrafts).where(eq(writeUpDrafts.gameId, game.id));
}
