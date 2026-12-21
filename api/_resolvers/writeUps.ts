// A game's write-up, drafted by Claude for the owner to check
// (#391): Mutation.draftWriteUp drafts one and saves it, Query.writeUpDraft
// reads it back, Mutation.publishWriteUp writes the owner's edit of it into
// `games.detail` and Mutation.discardWriteUp throws it away. Every one is the
// owner's alone, sent as JSON, for a game on the wishlist, Coming Soon or in
// the collection (#456). Removing a game deletes its draft with its other rows
// (removal.ts).
//
// A draft is written from the game's row, the text of every rulebook it has
// (`rulebook_text`) and its description (api/_lib/writeUp.ts says how).
// It is saved in `write_up_drafts`, never in `games`, so the games answer
// never carries it. There is no daily cap (the owner's decision): the spend
// cap set for the site in the Claude Console is the limit.
//
// Refusals, each with its own `extensions.code`:
//   - NO_SOURCES (409): neither a rulebook's text nor a description;
//   - SPEND_LIMIT (429): the Console's spend cap or the credit is spent;
//   - MODEL_REFUSED (502): Claude declined to write it;
//   - DRAFT_UNUSABLE (502): its answer was cut off, or isn't a write-up;
//   - MODEL_TIMEOUT (504): it took longer than WRITE_UP_TIMEOUT_MS;
//   - NOT_LISTED (409): the game was taken off the list;
//   - INVALID_WRITE_UP (400): a published write-up breaks the section rules;
//   - FORBIDDEN (403, context.ts's requireAdmin): not the owner, or not JSON.
// A failure on Anthropic's side gets one immediate retry, within the same
// time budget (api/_lib/claude.ts).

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
import { ApiError } from './errors.js';
import { PLACES } from './suggestions.js';

export interface WriteUpDeps {
  db: () => Promise<LibSQLDatabase>;
  /** One draft request, on a client the API builds (api/_api.ts), timing out after `timeoutMs`. */
  draft: (source: WriteUpSource, timeoutMs: number) => Promise<DraftReply>;
  /** One request for a game's cards (api/_lib/cardDraft.ts), on a client the API builds, timing out after `timeoutMs`. */
  draftCards: (
    source: WriteUpSource,
    kinds: readonly DraftKind[],
    timeoutMs: number,
    draft?: string,
    coverage?: string,
  ) => Promise<DraftReply>;
  /** The pass that has Claude say what each card quote backs (api/_lib/cardBacks.ts), on a client the API builds; none, and no quote is held to it. */
  draftBacks?: AskBacks;
  /** The clock, in ms: a draft's time, and the deadline its retry shares. */
  now?: () => number;
  /** Test seam for the time the model gets, its retry included. */
  budgetMs?: number;
}

/** A draft as the owner's sheet reads it: each section with what in it is in none of the sources. */
export interface DraftAnswer {
  gameId: string;
  /** The one-line description Claude wrote with it, when it keeps the rules (never stored: the owner's sheet shows it before Save). */
  short?: string | null;
  /** Why there is none, when Claude gave one that was refused. */
  shortNote?: string | null;
  sections: (Section & { unsourced: string[] })[];
  createdAt: number;
}

type GameRow = typeof games.$inferSelect;

/**
 * The game `id` names, if it is on the wishlist, Coming Soon or the shelf
 * (#456: any game can have a write-up and a rulebook); a removed one is refused.
 */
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
  sections: row.sections.map((s, i) => ({ ...s, unsourced: row.unsourced[i] ?? [] })),
  createdAt: row.createdAt,
});

/** `err` as the ApiError a draft's refusal comes to, with its code (and the two worth a look reported); any other failure is thrown as it is. */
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
  // The game may have been removed or moved while Claude drafted: the save
  // writes the draft only if the game is still listed.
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

/**
 * Publishes the owner's write-up as the game's `detail`, trimmed, once it
 * keeps the section rules (collectionRules.ts's, and writeUp.ts's count and
 * lengths), and deletes the draft; answers the sections as written.
 */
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
