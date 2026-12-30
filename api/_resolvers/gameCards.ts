// A game's cards from its rulebook (#517), game or part (#575; '' is the game): owner-only query,
// save, discard and generate. One row per part and kind in `game_cards`. Visitors see only
// approved cards (#575).

import { and, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { CARD_KINDS, gameCards, games, rulebooks, subGames } from '../_db/schema.js';
import { WRITE_UP_PLACES, sourceOf } from '../_db/writeUpStore.js';
import { cardsFrom, type DraftKind, type Dropped } from '../_lib/cardDraft.js';
import { longLines, type LongLine } from '../_lib/cardWriting.js';
import { storedCard } from '../_lib/storedCard.js';
import { ApiError } from './errors.js';
import { asApiError, writeUpGame, type WriteUpDeps } from './writeUps.js';

/** The most a card's JSON may hold. 80 lines and quotes of 400 characters are about 70 000. */
export const MAX_CARD_CHARS = 80_000;

/** A card as the owner's sheet reads it. */
export interface CardAnswer {
  /** The sub-game or tab it is for; '' for the game itself. */
  part: string;
  kind: (typeof CARD_KINDS)[number];
  status: 'draft' | 'approved';
  /** The card as JSON text. */
  body: string;
  /** The lines over a writing limit (cardWriting.ts). Found on each read, so an edited line counts. */
  tooLong: LongLine[];
  updatedAt: number;
}

const answerOf = (row: typeof gameCards.$inferSelect): CardAnswer => ({
  part: row.part,
  kind: row.kind,
  status: row.status,
  body: JSON.stringify(row.body),
  tooLong: longLines(row.kind, row.body),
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

/** The two reads that find `part` in a game: a sub-game's slug, or a rulebook tab's. */
export const partReads = (db: LibSQLDatabase, gameId: string | SQL, part: string) =>
  [
    db
      .select({ slug: subGames.slug })
      .from(subGames)
      .where(and(eq(subGames.gameId, gameId), eq(subGames.slug, part))),
    db
      .select({ key: rulebooks.key })
      .from(rulebooks)
      .where(and(eq(rulebooks.gameId, gameId), eq(rulebooks.slug, part))),
  ] as const;

/** Whether `part` is one of the game's parts. */
async function gameHasPart(db: LibSQLDatabase, gameId: string, part: string): Promise<boolean> {
  const [subs, tabs] = await db.batch(partReads(db, gameId, part));
  return subs.length > 0 || tabs.length > 0;
}

/** The game's part (itself, a sub-game or a tab), else INVALID_CARD. */
async function partOf(db: LibSQLDatabase, gameId: string, part: unknown): Promise<string> {
  if (part === undefined || part === null || part === '') return '';
  const refused = new ApiError(400, 'The game has no such part.', { code: 'INVALID_CARD' });
  if (typeof part !== 'string') throw refused;
  if (!(await gameHasPart(db, gameId, part))) throw refused;
  return part;
}

/** `text` parsed, if it is a JSON object within MAX_CARD_CHARS, or INVALID_CARD. */
function bodyOf(text: string): object {
  const refused = new ApiError(400, 'The card must be a JSON object of at most 80 000 characters.', {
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
  { kind, body: text, approve, part: partName }: { kind: unknown; body: string; approve: boolean; part?: unknown },
): Promise<CardAnswer> {
  const db = await deps.db();
  const game = await writeUpGame(db, id);
  const which = await partOf(db, game.id, partName);
  const part = kindOf(kind);
  const checked = storedCard(part, bodyOf(text));
  if ('problem' in checked) throw new ApiError(400, `Not saved: ${checked.problem}.`, { code: 'INVALID_CARD' });
  // A Dominion setup card without a `kingdom` line would drop Choose Kingdom cards
  // (mirrored in src/data/kingdomLine.ts).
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

/** The asked kinds (all if none), once each in part order; else INVALID_CARD. */
function kindsOf(asked: readonly string[] | null | undefined): DraftKind[] {
  if (!asked) return [...CARD_KINDS];
  const wanted = new Set(asked.map(kindOf));
  return CARD_KINDS.filter((k) => wanted.has(k));
}

/** Whether the `kind` part is approved, to tell why a save wrote nothing. */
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
    // Calculators are held to the page's shape (hands rules are text lists); a bad one is left out.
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

/** Drafts the asked parts (all if `kinds` is null) from the rulebook, replacing drafts but never approved parts. */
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
    // Saved only if the game is still listed as the statement runs (it may move while Claude drafts).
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
