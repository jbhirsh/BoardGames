// Query.games: the wishlist, the collection and what BoardGameGeek says
// about every game the site knows (#290's parts 2b and 4). Both lists take
// their awards, difficulty and, for the games the owner picked, BGG's
// summary from `bgg`, by BGG id.
//
// The collection is every game on the shelf or on its way, in the owner's
// order, with its games inside it and its rulebooks: the three tables
// imported once from test-fixtures/game-room.fixture.json, answered in the seed's
// own shape (CollectionGame), so e2e can stub the seed as it is. The page
// reads the collection from here alone (src/context/GamesContext.tsx).
//
// A game's honours are its BGG id's, or those of the id `honours_from`
// names (a later edition with none of its own shows the original's), plus
// the wins the owner confirmed that BGG doesn't list (`owner_awards`),
// which count as wins.
//
// The files are in Vercel Blob (#384): a rulebook carries its PDF's address,
// size and hash and a game its box art's address and hash, each once the
// indexing run (scripts/index-files.ts) has seen the file, and the page
// links straight to them. The address is the store's public one
// (api/_lib/blobFiles.ts) and a path: `site/rules/<key>.pdf` for a rulebook
// the site found itself (`rulebooks.in_site`), else `rules/<key>.pdf`. A rulebook's text is never in the
// answer: the rules assistant reads it from its own table.
//
// The cards the owner approved (#517, game_cards) ride along, so a game with
// no card written in code gets its setup card, Scoring Rules and Score
// Calculator from them, offline too; a draft never leaves the table.
//
// The answer is the same for every caller, signed in or not, so it can be
// served over GET and kept by the service worker; it reads no session.
// Deliberately no rate limit: it's one read with no write, and a per-IP
// counter would add a database write to every page load.

import { asc, eq, inArray } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { bggInfo, gameCards, games, ownerAwards, rulebooks, subGames } from '../_db/schema.js';
import type { CollectionGame } from '../_db/collectionRules.js';
import type { Honour } from '../_lib/bgg.js';
import { blobUrl, storedRulebookPath, type BlobBase } from '../_lib/blobFiles.js';
import { wishlist, type SuggestionsDeps, type WishlistGame } from './suggestions.js';

interface BggView {
  bggId: number;
  name: string;
  summary: string | null;
  weight: number | null;
  honours: Honour[];
}

type GameRow = typeof games.$inferSelect;

/**
 * A collection game as the answer gives it. Its columns are shared with
 * the wishlist's, so some may be null in the row's type; the import fills
 * them for every collection game, and the schema's non-null fields would
 * refuse an answer without one.
 */
type CollectionView = Omit<CollectionGame, 'players' | 'dur' | 'short' | 'group' | 'video' | 'image' | 'rulebooks'> &
  Pick<GameRow, 'players' | 'dur' | 'short' | 'video' | 'image'> & {
    group: string | null;
    art: Art | null;
    rulebooks: Array<CollectionGame['rulebooks'][number] & RulebookFile>;
  };

/** A game's box art in storage. */
interface Art {
  url: string;
  hash: string;
  edge: string | null;
}

/** Where a rulebook's PDF is and what it is, or nulls until it is indexed. */
interface RulebookFile {
  url: string | null;
  size: number | null;
  hash: string | null;
  changes?: Array<{ says: string; use: string }>;
}

/** A game's art, when the store is known and the indexing run has seen its picture. */
function artOf(base: BlobBase | null, g: Pick<GameRow, 'artPath' | 'artHash' | 'artEdge'>): Art | null {
  return base && g.artPath && g.artHash ? { url: blobUrl(base, g.artPath), hash: g.artHash, edge: g.artEdge } : null;
}

/** An approved card as the answer gives it: a game's part, the card as JSON text. */
interface ApprovedCard {
  gameId: string;
  kind: string;
  body: string;
}

export interface GamesAnswer {
  wishlist: Array<WishlistGame & { art: Art | null; rulebooks: Array<ReturnType<typeof rulebookView>> }>;
  bgg: BggView[];
  collection: CollectionView[];
  cards: ApprovedCard[];
}

/** Rows grouped by their game's id, in the order they came. */
function byGame<T extends { gameId: string }>(rows: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const r of rows) grouped.set(r.gameId, [...(grouped.get(r.gameId) ?? []), r]);
  return grouped;
}

/** A rulebook's stored differences from the owner's box, kept only as far as they have both sides; with none, the answer has no field. */
function changesOf(stored: string | null): { changes?: Array<{ says: string; use: string }> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? 'null');
  } catch {
    // Written by hand: a slip there must not take the whole collection down with it.
  }
  if (!Array.isArray(parsed)) return {};
  const rows = parsed.flatMap((row: unknown) => {
    const { says, use } = (row ?? {}) as { says?: unknown; use?: unknown };
    return typeof says === 'string' && typeof use === 'string' && says && use ? [{ says, use }] : [];
  });
  return rows.length > 0 ? { changes: rows } : {};
}

/** A rulebook as the answer gives it: only a file the indexing run has seen (it gave the hash) is linked. */
const rulebookView = (base: BlobBase | null, r: typeof rulebooks.$inferSelect) => ({
  key: r.key,
  sub: r.subSlug,
  slug: r.slug,
  label: r.label,
  url: base && r.hash ? blobUrl(base, storedRulebookPath(r)) : null,
  size: r.size,
  hash: r.hash,
  ...changesOf(r.changes),
});

/** The collection's tables, read at once, as the answer's list; `books` are every game's rulebooks. */
async function collection(
  db: LibSQLDatabase,
  base: BlobBase | null,
  books: Map<string, Array<typeof rulebooks.$inferSelect>>,
): Promise<CollectionView[]> {
  const [owned, subs] = await Promise.all([
    db
      .select()
      .from(games)
      .where(inArray(games.status, ['owned', 'arriving']))
      .orderBy(asc(games.position)),
    db.select().from(subGames).orderBy(asc(subGames.position)),
  ]);
  const subsOf = byGame(subs);
  const booksOf = books;
  return owned.map((g) => ({
    id: g.id,
    status: g.status === 'arriving' ? 'ARRIVING' : 'OWNED',
    arriving: g.arriving,
    group: g.collectionGroup,
    name: g.name,
    players: g.players,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    // A game moved from the wishlist can have no time yet; the answer says blank, since one null here would fail the whole games query.
    dur: g.dur ?? '',
    minutes: g.minutes,
    short: g.short,
    description: g.description,
    keywords: g.keywords,
    video: g.video,
    image: g.image,
    art: artOf(base, g),
    bggId: g.bggId,
    rpgId: g.rpgId,
    weight: g.weight,
    bggSummary: g.bggSummary,
    detail: g.detail,
    houseRules: g.houseRules,
    rulebooks: (booksOf.get(g.id) ?? []).map((r) => rulebookView(base, r)),
    subgames: (subsOf.get(g.id) ?? []).map((s) => ({
      slug: s.slug,
      kind: s.kind,
      name: s.name,
      players: s.players,
      minPlayers: s.minPlayers,
      maxPlayers: s.maxPlayers,
      dur: s.dur,
      minutes: s.minutes,
      short: s.short,
      description: s.description,
      video: s.video,
      bggId: s.bggId,
      weight: s.weight,
      keywords: s.keywords,
      detail: s.detail,
      art: artOf(base, s),
    })),
  }));
}

export async function listGames(deps: Pick<SuggestionsDeps, 'db'>, base: BlobBase | null): Promise<GamesAnswer> {
  const db = await deps.db();
  const [wanted, books, infos, awards, approved] = await Promise.all([
    wishlist(deps),
    db.select().from(rulebooks).orderBy(asc(rulebooks.position)),
    db.select().from(bggInfo),
    db.select().from(ownerAwards),
    db.select().from(gameCards).where(eq(gameCards.status, 'approved')),
  ]);
  const booksOf = byGame(books);
  const shelf = await collection(db, base, booksOf);
  const honoursOf = new Map(infos.map((i) => [i.bggId, i.honours]));
  const owned = new Map<number, Honour[]>();
  for (const a of awards) {
    owned.set(a.bggId, [...(owned.get(a.bggId) ?? []), { name: a.name, year: a.year, result: a.result, own: true }]);
  }
  const bgg: BggView[] = infos.map((i) => ({
    bggId: i.bggId,
    name: i.name,
    summary: i.summary,
    weight: i.weight,
    honours: [
      ...(i.honoursFrom == null ? i.honours : (honoursOf.get(i.honoursFrom) ?? [])),
      ...(owned.get(i.bggId) ?? []),
    ],
  }));
  // The owner's awards show even for an id BGG hasn't been asked about yet
  // (its row comes with the next production build's refresh).
  const listed = new Set(infos.map((i) => i.bggId));
  for (const [bggId, honours] of owned) {
    if (listed.has(bggId)) continue;
    const named = [...wanted, ...shelf].find((g) => g.bggId === bggId);
    bgg.push({ bggId, name: named?.name ?? `BoardGameGeek ${bggId}`, summary: null, weight: null, honours });
  }
  bgg.sort((a, b) => a.bggId - b.bggId);
  return {
    wishlist: wanted.map((g) => ({
      ...g,
      art: artOf(base, g),
      rulebooks: (booksOf.get(g.id) ?? []).map((r) => rulebookView(base, r)),
    })),
    bgg,
    collection: shelf,
    // Only an approved card: a draft is the owner's alone (gameCards.ts).
    // A part's card is keyed `game.part` (`card-deck.hearts`), as the code's setup cards are.
    cards: approved.map((c) => ({
      gameId: c.part === '' ? c.gameId : `${c.gameId}.${c.part}`,
      kind: c.kind,
      body: JSON.stringify(c.body),
    })),
  };
}
