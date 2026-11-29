// Query.games: the wishlist, the collection and what BoardGameGeek says
// about every game the site knows (#290's parts 2b and 4). Both lists take
// their awards, difficulty and, for the games the owner picked, BGG's
// summary from `bgg`, by BGG id.
//
// The collection is every game on the shelf or on its way, in the owner's
// order, with its games inside it and its rulebooks: the three tables
// imported once from data/seed.json, answered in the seed's
// own shape (CollectionGame), so e2e can stub the seed as it is. The page
// reads the collection from here alone (src/context/GamesContext.tsx).
//
// A game's honours are its BGG id's, or those of the id `honours_from`
// names (a later edition with none of its own shows the original's), plus
// the wins the owner confirmed that BGG doesn't list (`owner_awards`),
// which count as wins.
//
// The answer is the same for every caller, signed in or not, so it can be
// served over GET and kept by the service worker; it reads no session.
// Deliberately no rate limit: it's one read with no write, and a per-IP
// counter would add a database write to every page load.

import { asc, inArray } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { bggInfo, games, ownerAwards, rulebooks, subGames } from '../_db/schema.js';
import type { CollectionGame } from '../_db/collectionRules.js';
import type { Honour } from '../_lib/bgg.js';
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
type CollectionView = Omit<CollectionGame, 'players' | 'dur' | 'short' | 'group' | 'video' | 'image'> &
  Pick<GameRow, 'players' | 'dur' | 'short' | 'video' | 'image'> & { group: string | null };

export interface GamesAnswer {
  wishlist: WishlistGame[];
  bgg: BggView[];
  collection: CollectionView[];
}

/** Rows grouped by their game's id, in the order they came. */
function byGame<T extends { gameId: string }>(rows: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const r of rows) grouped.set(r.gameId, [...(grouped.get(r.gameId) ?? []), r]);
  return grouped;
}

/** The collection's three tables, read at once, as the answer's list. */
async function collection(db: LibSQLDatabase): Promise<CollectionView[]> {
  const [owned, subs, books] = await Promise.all([
    db
      .select()
      .from(games)
      .where(inArray(games.status, ['owned', 'arriving']))
      .orderBy(asc(games.position)),
    db.select().from(subGames).orderBy(asc(subGames.position)),
    db.select().from(rulebooks).orderBy(asc(rulebooks.position)),
  ]);
  const subsOf = byGame(subs);
  const booksOf = byGame(books);
  return owned.map((g) => ({
    id: g.id,
    status: g.status === 'arriving' ? 'ARRIVING' : 'OWNED',
    arriving: g.arriving,
    group: g.collectionGroup,
    name: g.name,
    players: g.players,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    dur: g.dur,
    minutes: g.minutes,
    short: g.short,
    description: g.description,
    keywords: g.keywords,
    video: g.video,
    image: g.image,
    bggId: g.bggId,
    bggSummary: g.bggSummary,
    detail: g.detail,
    houseRules: g.houseRules,
    rulebooks: (booksOf.get(g.id) ?? []).map((r) => ({ key: r.key, sub: r.subSlug, slug: r.slug, label: r.label })),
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
      detail: s.detail,
    })),
  }));
}

export async function listGames(deps: Pick<SuggestionsDeps, 'db'>): Promise<GamesAnswer> {
  const db = await deps.db();
  const [wanted, shelf, infos, awards] = await Promise.all([
    wishlist(deps),
    collection(db),
    db.select().from(bggInfo),
    db.select().from(ownerAwards),
  ]);
  const honoursOf = new Map(infos.map((i) => [i.bggId, i.honours]));
  const owned = new Map<number, Honour[]>();
  for (const a of awards) {
    owned.set(a.bggId, [...(owned.get(a.bggId) ?? []), { name: a.name, year: a.year, result: 'Winner' }]);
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
  return { wishlist: wanted, bgg, collection: shelf };
}
