// A game's cards drafted from its rulebook (#517): Query.gameCards reads
// them, Mutation.saveGameCard saves one part (a draft, or approved at once)
// and Mutation.discardGameCard throws one away. Every one is the owner's
// alone, sent as JSON, for a game on the wishlist, Coming Soon or the
// shelf (writeUps.ts's writeUpGame). A card is one row for each kind in
// `game_cards`, so the owner approves each part on its own; `body` is the
// card as JSON text, whose shape is the part's (setup lines, scoring rules,
// the calculator's type). Removing a game deletes its cards (removal.ts).
//
// A save is checked at this boundary (api/_lib/storedCard.ts): the body must
// be the shape the part has, the shape the page reads, with plain text in
// every line, and only that shape's fields are stored.
//
// Approving a part the game has written in code is refused with CODE_CARD
// (409), since code wins (api/_lib/codeCards.ts).
//
// Refusals: INVALID_CARD (400) for a kind no part has, a body that isn't
// a JSON object within MAX_CARD_CHARS, or one that isn't its part's card; NOT_LISTED (409) and the unknown or
// invalid id of writeUps.ts's writeUpGame; FORBIDDEN (403, context.ts's
// requireAdmin) for anyone else.
//
// Mutation.generateGameCards has Claude draft the parts asked for from the
// game's rulebook text (api/_lib/cardDraft.ts says how, and what each card
// holds) and saves each as a `draft`. A part already approved is never
// overwritten: it comes back untouched, in `kept`, and when every part asked
// for is approved Claude isn't asked at all. Its refusals are writeUps.ts's
// (NO_SOURCES when the game has no rulebook text, SPEND_LIMIT,
// MODEL_REFUSED, DRAFT_UNUSABLE, MODEL_TIMEOUT), and INVALID_CARD (400) for a
// kind no part has.

import * as Sentry from '@sentry/node';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { CARD_KINDS, gameCards, games } from '../_db/schema.js';
import { WRITE_UP_PLACES, sourceOf } from '../_db/writeUpStore.js';
import { cardsFrom, type DraftKind, type Dropped } from '../_lib/cardDraft.js';
import { codeHasPart } from '../_lib/codeCards.js';
import { storedCard } from '../_lib/storedCard.js';
import { DraftRefused } from '../_lib/writeUpRun.js';
import { ApiError } from './errors.js';
import { writeUpGame, type WriteUpDeps } from './writeUps.js';

/** The most a card's JSON may hold: a setup card of 40 lines with quotes is about 10 000. */
export const MAX_CARD_CHARS = 30_000;

const PART_NAMES = { setup: 'setup card', scoring: 'Scoring Rules', calculator: 'Score Calculator' } as const;

/** A card as the owner's sheet reads it. */
export interface CardAnswer {
  kind: (typeof CARD_KINDS)[number];
  status: 'draft' | 'approved';
  /** The card as JSON text. */
  body: string;
  updatedAt: number;
}

const answerOf = (row: typeof gameCards.$inferSelect): CardAnswer => ({
  kind: row.kind,
  status: row.status,
  body: JSON.stringify(row.body),
  updatedAt: row.updatedAt,
});

/** The kind `kind` names, or INVALID_CARD. */
function kindOf(kind: unknown): (typeof CARD_KINDS)[number] {
  const found = CARD_KINDS.find((k) => k === kind);
  if (!found) throw new ApiError(400, 'The card is of no kind the site knows.', { code: 'INVALID_CARD' });
  return found;
}

/** `text` parsed, if it is a JSON object within MAX_CARD_CHARS, or INVALID_CARD. */
function bodyOf(text: string): object {
  const refused = new ApiError(400, 'The card must be a JSON object of at most 30 000 characters.', {
    code: 'INVALID_CARD',
  });
  if (text.length > MAX_CARD_CHARS) throw refused;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw refused;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw refused;
  return body;
}

/** The game's saved cards, in no particular order of kind. */
export async function gameCardsOf(deps: Pick<WriteUpDeps, 'db'>, id: unknown): Promise<CardAnswer[]> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  return (await db.select().from(gameCards).where(eq(gameCards.gameId, game.id))).map(answerOf);
}

/** Saves one part of the game's card, replacing the earlier one; `approve` shows it to visitors. */
export async function saveGameCard(
  deps: Pick<WriteUpDeps, 'db' | 'now'>,
  id: unknown,
  kind: unknown,
  text: string,
  approve: boolean,
): Promise<CardAnswer> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const part = kindOf(kind);
  if (approve && codeHasPart(game.id, part)) {
    throw new ApiError(
      409,
      `${game.name} has its ${PART_NAMES[part]} written in code, which wins: discard this card.`,
      {
        code: 'CODE_CARD',
      },
    );
  }
  const checked = storedCard(part, bodyOf(text));
  if ('problem' in checked) throw new ApiError(400, `Not saved: ${checked.problem}.`, { code: 'INVALID_CARD' });
  const row = {
    gameId: game.id,
    kind: part,
    status: approve ? ('approved' as const) : ('draft' as const),
    body: checked.card,
    updatedAt: (deps.now ?? Date.now)(),
  };
  await db
    .insert(gameCards)
    .values(row)
    .onConflictDoUpdate({
      target: [gameCards.gameId, gameCards.kind],
      set: { status: row.status, body: row.body, updatedAt: row.updatedAt },
    });
  return answerOf(row);
}

/** Deletes one part of the game's card, if it has one. */
export async function discardGameCard(deps: Pick<WriteUpDeps, 'db'>, id: unknown, kind: unknown): Promise<void> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  await db.delete(gameCards).where(and(eq(gameCards.gameId, game.id), eq(gameCards.kind, kindOf(kind))));
}

/** What Generate comes to, as the owner's sheet reads it. */
export interface GeneratedCards {
  /** The parts asked for that are saved now: the new drafts, and any already approved part as it was. */
  cards: CardAnswer[];
  /** The parts asked for that were already approved, and so left untouched. */
  kept: string[];
  /** The parts asked for with nothing sourced to save. */
  notStored: string[];
  /** The lines left out because their quote isn't on the page they cite. */
  unsourced: Dropped[];
}

/** The kinds asked for (every kind when none), each once, in the order the parts have; INVALID_CARD for one no part has. */
function kindsOf(asked: readonly string[] | null | undefined): DraftKind[] {
  if (!asked) return [...CARD_KINDS];
  const wanted = new Set(asked.map(kindOf));
  return CARD_KINDS.filter((k) => wanted.has(k));
}

/** Whether the game's `kind` part is approved now (so a save that wrote nothing was refused for that, not for the game). */
async function isApproved(db: LibSQLDatabase, gameId: string, kind: string): Promise<boolean> {
  const [row] = await db
    .select({ status: gameCards.status })
    .from(gameCards)
    .where(and(eq(gameCards.gameId, gameId), eq(gameCards.kind, kindOf(kind))));
  return row?.status === 'approved';
}

/** Claude's cards for the game, each refusal an ApiError with its code (and the two worth a look reported). */
async function draftedCards(deps: WriteUpDeps, game: Parameters<typeof sourceOf>[1], kinds: DraftKind[]) {
  try {
    const source = await sourceOf(await deps.db(), game);
    return await cardsFrom((s, k, ms) => deps.draftCards(s, k, ms), source, kinds, deps);
  } catch (err) {
    if (!(err instanceof DraftRefused)) throw err;
    if (err.notice) {
      const { message, tags } = err.notice;
      if (tags) Sentry.captureMessage(message, { level: 'warning', tags });
      else Sentry.captureMessage(message, 'warning');
    }
    throw new ApiError(err.status, err.message, { code: err.code }, err.cause);
  }
}

/**
 * Drafts the parts of the game's card that are asked for (all three when
 * `kinds` is null) from its rulebook and saves each as a draft, replacing an
 * earlier draft but never an approved part.
 */
export async function generateGameCards(
  deps: WriteUpDeps,
  id: unknown,
  asked: readonly string[] | null | undefined,
): Promise<GeneratedCards> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const kinds = kindsOf(asked);
  const approved = (
    await db
      .select({ kind: gameCards.kind })
      .from(gameCards)
      .where(and(eq(gameCards.gameId, game.id), eq(gameCards.status, 'approved'), inArray(gameCards.kind, kinds)))
  ).map((row) => row.kind);
  const open = kinds.filter((k) => !approved.includes(k));
  const { cards, unsourced, missing } =
    open.length === 0 ? { cards: {}, unsourced: [], missing: [] } : await draftedCards(deps, game, open);
  const updatedAt = (deps.now ?? Date.now)();
  for (const [kind, body] of Object.entries(cards)) {
    // Saved only if the game is still listed as the statement runs (it may have been removed
    // or moved while Claude drafted), as saveDraft does for a write-up.
    const stored = await db
      .insert(gameCards)
      .select(
        db
          .select({
            gameId: games.id,
            kind: sql`${kindOf(kind)}`.as('kind'),
            status: sql`'draft'`.as('status'),
            body: sql`${JSON.stringify(body)}`.as('body'),
            updatedAt: sql`${updatedAt}`.as('updated_at'),
          })
          .from(games)
          .where(and(eq(games.id, game.id), inArray(games.status, [...WRITE_UP_PLACES]))),
      )
      .onConflictDoUpdate({
        target: [gameCards.gameId, gameCards.kind],
        set: { status: 'draft', body: sql`excluded.body`, updatedAt: sql`excluded.updated_at` },
        // An approval made while Claude drafted is kept.
        setWhere: ne(gameCards.status, 'approved'),
      })
      .returning({ kind: gameCards.kind });
    if (stored.length === 0 && !(await isApproved(db, game.id, kind))) {
      throw new ApiError(409, `${game.name} was moved just now: look again`);
    }
  }
  const saved = await db
    .select()
    .from(gameCards)
    .where(and(eq(gameCards.gameId, game.id), inArray(gameCards.kind, kinds)));
  const kept = saved.filter((row) => row.status === 'approved').map((row) => row.kind);
  return { cards: saved.map(answerOf), kept, notStored: missing, unsourced };
}
