// A game's cards drafted from its rulebook (#517), for the game or for one of
// its parts (#575: a sub-game such as Hearts, or a rulebook tab such as Cities
// and Knights; `part` is '' for the game itself): Query.gameCards reads
// them, Mutation.saveGameCard saves one part (a draft, or approved at once)
// and Mutation.discardGameCard throws one away. Every one is the owner's
// alone, sent as JSON, for a game on the wishlist, Coming Soon or the
// shelf (writeUps.ts's writeUpGame). A card is one row for each part and kind in
// `game_cards`, so the owner approves each part on its own; `body` is the
// card as JSON text, whose shape is the part's (setup lines, scoring rules,
// the calculator's type). Removing a game deletes its cards (removal.ts).
//
// A save is checked at this boundary (api/_lib/storedCard.ts): the body must
// be the shape the part has, the shape the page reads, with plain text in
// every line, and only that shape's fields are stored.
//
// An approved card replaces one written in code (#575). The one refusal:
// approving a Dominion setup card with no `kingdom` line, NEEDS_KINGDOM (409),
// which would drop its Choose Kingdom cards button (src/data/padSwitch.ts has
// the page's copy of the check).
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

import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { CARD_KINDS, gameCards, games, rulebooks, subGames } from '../_db/schema.js';
import { WRITE_UP_PLACES, sourceOf } from '../_db/writeUpStore.js';
import { cardsFrom, type DraftKind, type Dropped } from '../_lib/cardDraft.js';
import { storedCard } from '../_lib/storedCard.js';
import { ApiError } from './errors.js';
import { asApiError, writeUpGame, type WriteUpDeps } from './writeUps.js';

/** The most a card's JSON may hold: a setup card of 40 lines with quotes is about 10 000. */
export const MAX_CARD_CHARS = 30_000;

/** A card as the owner's sheet reads it. */
export interface CardAnswer {
  /** The sub-game or tab it is for; '' for the game itself. */
  part: string;
  kind: (typeof CARD_KINDS)[number];
  status: 'draft' | 'approved';
  /** The card as JSON text. */
  body: string;
  updatedAt: number;
}

const answerOf = (row: typeof gameCards.$inferSelect): CardAnswer => ({
  part: row.part,
  kind: row.kind,
  status: row.status,
  body: JSON.stringify(row.body),
  updatedAt: row.updatedAt,
});

/** Whether approving this Dominion setup card would drop the Choose Kingdom cards button, on the line id `kingdom`. */
function lacksKingdom(gameId: string, part: string, card: object): boolean {
  if (gameId !== 'dominion' || (part !== '' && part !== 'intrigue')) return false;
  return !(card as { lines: { id: string }[] }).lines.some((l) => l.id === 'kingdom');
}

/** The kind `kind` names, or INVALID_CARD. */
function kindOf(kind: unknown): (typeof CARD_KINDS)[number] {
  const found = CARD_KINDS.find((k) => k === kind);
  if (!found) throw new ApiError(400, 'The card is of no kind the site knows.', { code: 'INVALID_CARD' });
  return found;
}

/** Whether `part` is one of the game's parts: a sub-game's slug or a rulebook tab's (plays.ts asks too). */
export async function gameHasPart(db: LibSQLDatabase, gameId: string, part: string): Promise<boolean> {
  const [sub] = await db
    .select({ slug: subGames.slug })
    .from(subGames)
    .where(and(eq(subGames.gameId, gameId), eq(subGames.slug, part)));
  if (sub) return true;
  const [tab] = await db
    .select({ key: rulebooks.key })
    .from(rulebooks)
    .where(and(eq(rulebooks.gameId, gameId), eq(rulebooks.slug, part)));
  return tab !== undefined;
}

/**
 * The part the game has, or INVALID_CARD: '' (the game itself), one of its
 * sub-games' slugs or one of its rulebook tabs' slugs.
 */
async function partOf(db: LibSQLDatabase, gameId: string, part: unknown): Promise<string> {
  if (part === undefined || part === null || part === '') return '';
  const refused = new ApiError(400, 'The game has no such part.', { code: 'INVALID_CARD' });
  if (typeof part !== 'string') throw refused;
  if (!(await gameHasPart(db, gameId, part))) throw refused;
  return part;
}

/** `text` parsed, if it is a JSON object within MAX_CARD_CHARS, or INVALID_CARD. */
function bodyOf(text: string): object {
  const refused = new ApiError(400, 'The card must be a JSON object of at most 30 000 characters.', {
    code: 'INVALID_CARD',
  });
  if (text.length > MAX_CARD_CHARS) throw refused;
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: the body stays null, refused below with every other body that is no object.
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw refused;
  return body;
}

/** The game's saved cards, in no particular order of kind. */
export async function gameCardsOf(deps: Pick<WriteUpDeps, 'db'>, id: unknown, part?: unknown): Promise<CardAnswer[]> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const which = await partOf(db, game.id, part);
  return (
    await db
      .select()
      .from(gameCards)
      .where(and(eq(gameCards.gameId, game.id), eq(gameCards.part, which)))
  ).map(answerOf);
}

/** Saves one part of the game's card, replacing the earlier one; `approve` shows it to visitors. */
export async function saveGameCard(
  deps: Pick<WriteUpDeps, 'db' | 'now'>,
  id: unknown,
  kind: unknown,
  text: string,
  approve: boolean,
  partName?: unknown,
): Promise<CardAnswer> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const which = await partOf(db, game.id, partName);
  const part = kindOf(kind);
  const checked = storedCard(part, bodyOf(text));
  if ('problem' in checked) throw new ApiError(400, `Not saved: ${checked.problem}.`, { code: 'INVALID_CARD' });
  if (approve && part === 'setup' && lacksKingdom(game.id, which, checked.card)) {
    throw new ApiError(409, 'Not approved: this card would drop the Choose Kingdom cards button.', {
      code: 'NEEDS_KINGDOM',
    });
  }
  const row = {
    gameId: game.id,
    part: which,
    kind: part,
    status: approve ? ('approved' as const) : ('draft' as const),
    body: checked.card,
    updatedAt: (deps.now ?? Date.now)(),
  };
  await db
    .insert(gameCards)
    .values(row)
    .onConflictDoUpdate({
      target: [gameCards.gameId, gameCards.part, gameCards.kind],
      set: { status: row.status, body: row.body, updatedAt: row.updatedAt },
    });
  return answerOf(row);
}

/** Deletes one part of the game's card, if it has one. */
export async function discardGameCard(
  deps: Pick<WriteUpDeps, 'db'>,
  id: unknown,
  kind: unknown,
  part?: unknown,
): Promise<void> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const which = await partOf(db, game.id, part);
  await db
    .delete(gameCards)
    .where(and(eq(gameCards.gameId, game.id), eq(gameCards.part, which), eq(gameCards.kind, kindOf(kind))));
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
async function isApproved(db: LibSQLDatabase, gameId: string, part: string, kind: string): Promise<boolean> {
  const [row] = await db
    .select({ status: gameCards.status })
    .from(gameCards)
    .where(and(eq(gameCards.gameId, gameId), eq(gameCards.part, part), eq(gameCards.kind, kindOf(kind))));
  return row?.status === 'approved';
}

/** Claude's cards for the game, each refusal an ApiError with its code. */
async function draftedCards(deps: WriteUpDeps, game: Parameters<typeof sourceOf>[1], kinds: DraftKind[], part: string) {
  try {
    const source = await sourceOf(await deps.db(), game, part, { withBase: true });
    const drafted = await cardsFrom(
      (s, k, ms, draft, coverage) => deps.draftCards(s, k, ms, draft, coverage),
      source,
      kinds,
      {
        now: deps.now,
        review: true,
        budgetMs: deps.budgetMs,
        askBacks: deps.draftBacks,
      },
    );
    // A calculator is held to the shape the page reads (hands' rules are lists Claude wrote as text): one that
    // isn't is left out, as a line whose quote isn't on its page is.
    const calculator = drafted.cards.calculator;
    if (calculator) {
      const checked = storedCard('calculator', calculator);
      if ('problem' in checked) {
        const cards = { ...drafted.cards };
        delete cards.calculator;
        const left: Dropped = { kind: 'calculator', text: 'Score Calculator', reason: checked.problem };
        return {
          cards,
          unsourced: [...drafted.unsourced, left],
          missing: [...drafted.missing, 'calculator' as const],
        };
      }
    }
    return drafted;
  } catch (err) {
    return asApiError(err);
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
  partName?: unknown,
): Promise<GeneratedCards> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const which = await partOf(db, game.id, partName);
  const kinds = kindsOf(asked);
  const approved = (
    await db
      .select({ kind: gameCards.kind })
      .from(gameCards)
      .where(
        and(
          eq(gameCards.gameId, game.id),
          eq(gameCards.part, which),
          eq(gameCards.status, 'approved'),
          inArray(gameCards.kind, kinds),
        ),
      )
  ).map((row) => row.kind);
  const open = kinds.filter((k) => !approved.includes(k));
  const { cards, unsourced, missing } =
    open.length === 0 ? { cards: {}, unsourced: [], missing: [] } : await draftedCards(deps, game, open, which);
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
            part: sql`${which}`.as('part'),
            kind: sql`${kindOf(kind)}`.as('kind'),
            status: sql`'draft'`.as('status'),
            body: sql`${JSON.stringify(body)}`.as('body'),
            updatedAt: sql`${updatedAt}`.as('updated_at'),
          })
          .from(games)
          .where(and(eq(games.id, game.id), inArray(games.status, [...WRITE_UP_PLACES]))),
      )
      .onConflictDoUpdate({
        target: [gameCards.gameId, gameCards.part, gameCards.kind],
        set: { status: 'draft', body: sql`excluded.body`, updatedAt: sql`excluded.updated_at` },
        // An approval made while Claude drafted is kept.
        setWhere: ne(gameCards.status, 'approved'),
      })
      .returning({ kind: gameCards.kind });
    if (stored.length === 0 && !(await isApproved(db, game.id, which, kind))) {
      throw new ApiError(409, `${game.name} was moved just now: look again`);
    }
  }
  const saved = await db
    .select()
    .from(gameCards)
    .where(and(eq(gameCards.gameId, game.id), eq(gameCards.part, which), inArray(gameCards.kind, kinds)));
  const kept = saved.filter((row) => row.status === 'approved').map((row) => row.kind);
  return { cards: saved.map(answerOf), kept, notStored: missing, unsourced };
}
