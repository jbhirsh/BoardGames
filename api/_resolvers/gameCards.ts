// A game's cards drafted from its rulebook (#517): Query.gameCards reads
// them, Mutation.saveGameCard saves one part (a draft, or approved at once)
// and Mutation.discardGameCard throws one away. Every one is the owner's
// alone, sent as JSON, for a game on the wishlist, Coming Soon or the
// shelf (writeUps.ts's writeUpGame). A card is one row for each kind in
// `game_cards`, so the owner approves each part on its own; `body` is the
// card as JSON text, whose shape is the part's (setup lines, scoring rules,
// the calculator's type). Removing a game deletes its cards (removal.ts).
//
// Refusals: INVALID_CARD (400) for a kind no part has, or a body that isn't
// a JSON object within MAX_CARD_CHARS; NOT_LISTED (409) and the unknown or
// invalid id of writeUps.ts's writeUpGame; FORBIDDEN (403, context.ts's
// requireAdmin) for anyone else.

import { and, eq } from 'drizzle-orm';
import { CARD_KINDS, gameCards } from '../_db/schema.js';
import { ApiError } from './errors.js';
import { writeUpGame, type WriteUpDeps } from './writeUps.js';

/** The most a card's JSON may hold: a setup card of 40 lines with quotes is about 10 000. */
export const MAX_CARD_CHARS = 30_000;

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
  const row = {
    gameId: game.id,
    kind: kindOf(kind),
    status: approve ? ('approved' as const) : ('draft' as const),
    body: bodyOf(text),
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
