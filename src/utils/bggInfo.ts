import type { Award, Game, KeywordId, SubGame, WishlistItem, WishlistSection } from '../data/types';
import { KW, WISHLIST_TYPES } from '../data/keywords';
import { rulesOf, type AnsweredRulebook } from '../data/collection';
import { shortDesc } from './shortDesc';

/**
 * What BoardGameGeek says about a game, by its BGG id, as the games query
 * answers it (Query.games's `bgg`): the collection's games and the
 * wishlist's alike take their difficulty, awards and summary from here.
 */
export interface BggEntry {
  bggId: number;
  summary?: string | null;
  weight?: number | null;
  honours: ReadonlyArray<{ name: string; year?: number | null; result: string; own?: boolean | null }>;
}

/** A wishlist game as the games query answers it (Query.games's `wishlist`). */
export interface ListedGame {
  id: string;
  name: string;
  source: 'CURATED' | 'FRIEND' | 'OWNER';
  suggestedBy?: string | null;
  note: string;
  players?: string | null;
  minPlayers: number;
  maxPlayers: number;
  dur?: string | null;
  minutes: number;
  description: string;
  keywords: readonly string[];
  section?: string | null;
  expands?: string | null;
  expandsKind?: string | null;
  video?: string | null;
  /** Box art as it was before the files moved to storage (#384): a path no longer served, or a BoardGameGeek link, which still shows. */
  image?: string | null;
  /** Its box art in storage, once the indexing run has seen the file. */
  art?: { url: string; edge?: string | null } | null;
  bggId?: number | null;
  rpgId?: number | null;
  year?: number | null;
  /** The line the owner wrote for its card, if any. */
  short?: string | null;
  /** Its write-up (#456: a wishlist game can have one). */
  detail?: ReadonlyArray<{ heading: string; body: string }>;
  /** Its rulebooks (#456). */
  rulebooks?: readonly AnsweredRulebook[];
}

export type BggIndex = ReadonlyMap<number, BggEntry>;

/** The query's `bgg` rows by id. */
export const indexBgg = (rows: readonly BggEntry[]): BggIndex => new Map(rows.map((r) => [r.bggId, r]));

const awardsOf = (entry: BggEntry | undefined): Award[] =>
  (entry?.honours ?? []).map((h) => ({
    name: h.name,
    ...(h.year == null ? {} : { year: h.year }),
    result: h.result,
    ...(h.own ? { own: true } : {}),
  }));

const isSection = (v: unknown): v is WishlistSection =>
  typeof v === 'string' && v !== 'suggested' && Object.hasOwn(WISHLIST_TYPES, v);

/**
 * A game or a game inside one with what BoardGameGeek says about its id:
 * its weight and awards, and, for a game the owner picked (`bggSummary`),
 * BGG's summary in place of its own line. Anything BGG hasn't got leaves
 * the game as it is.
 */
function withBggInfo<T extends Game | SubGame>(game: T, info: BggIndex): T {
  const entry = game.bgg === undefined ? undefined : info.get(game.bgg);
  if (!entry) return game;
  const picked = 'bggSummary' in game && game.bggSummary && entry.summary;
  return {
    ...game,
    ...(entry.weight == null ? {} : { weight: entry.weight }),
    awards: awardsOf(entry),
    ...(picked ? { short: entry.summary } : {}),
  };
}

/** The collection with BGG's data, its games inside games included. */
export function collectionWithBgg(games: readonly Game[], info: BggIndex): Game[] {
  return games.map((g) =>
    withBggInfo(g.subgames ? { ...g, subgames: g.subgames.map((s) => withBggInfo(s, info)) } : g, info),
  );
}

const SOURCES = { CURATED: 'curated', FRIEND: 'friend', OWNER: 'owner' } as const;

/**
 * The art a game shows: its file in storage, else a link to another server
 * (a friend's suggestion's BoardGameGeek thumbnail), and not the path the
 * site served the art at before the files moved, which it no longer does.
 */
const imageOf = (g: ListedGame): string | undefined =>
  g.art?.url ?? (g.image && /^https:\/\//.test(g.image) ? g.image : undefined);

/**
 * A wishlist game as the cards and rows take it. Its line is BGG's summary,
 * else the description's first sentence; a friend's note follows the
 * description, quoted. Unknown details match every filter rather than none:
 * min 1, max 99, mins 0 (which the duration filter treats as "any"), no
 * keywords.
 */
export function toWishlistItem(g: ListedGame, info: BggIndex): WishlistItem {
  const img = imageOf(g);
  const entry = g.bggId == null ? undefined : info.get(g.bggId);
  const source = SOURCES[g.source];
  const credit = g.note ? `“${g.note}”` : '';
  const blurb = g.description;
  const desc =
    [blurb, credit].filter(Boolean).join(' ') || (source === 'owner' ? 'Added by the owner.' : 'No description yet.');
  return {
    id: g.id,
    name: g.name,
    desc,
    blurb,
    short: g.short || entry?.summary || shortDesc(desc),
    yt: g.video ?? `how to play ${g.name} board game`,
    players: g.players ?? '',
    min: g.minPlayers,
    max: g.maxPlayers,
    mins: g.minutes,
    dur: g.dur ?? '',
    kw: g.keywords.filter((k): k is KeywordId => Object.hasOwn(KW, k)),
    type: isSection(g.section) ? g.section : 'suggested',
    awards: awardsOf(entry),
    detail: g.detail?.map((d) => ({ ...d })) ?? [],
    ...rulesOf([...(g.rulebooks ?? [])], null),
    source,
    ...(g.bggId == null ? {} : { bgg: g.bggId }),
    ...(g.rpgId == null ? {} : { rpg: g.rpgId }),
    ...(g.year == null ? {} : { year: g.year }),
    ...(entry?.weight == null ? {} : { weight: entry.weight }),
    ...(g.suggestedBy ? { suggestedBy: g.suggestedBy } : {}),
    ...(g.expands ? { expands: g.expands } : {}),
    ...(g.expandsKind === 'version' ? { expandsKind: 'version' as const } : {}),
    ...(img ? { img } : {}),
    ...(g.art?.edge ? { imgEdge: g.art.edge } : {}),
  };
}
