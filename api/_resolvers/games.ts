// Query.games (#290): wishlist, collection (seed's shape, so e2e stubs it) and BGG data.
// Honors are the BGG id's, or `honours_from`'s, plus the owner's. The approved cards are a second
// query (approvedCards), as they are bulky and the list draws without them. Dominion's pictures are a
// third (kingdomPictures), as only its pages show them. Every caller gets the same,
// cacheable over GET. No rate limit, which would add a write per load.

import type { SuggestionsDeps } from './deps.js';
import { and, asc, eq, inArray, like, notLike } from 'drizzle-orm';
import { bggInfo, gameCards, games, ownerAwards, rulebooks, scorePictures, subGames } from '../_db/schema.js';
import type { CollectionGame } from '../_db/collectionRules.js';
import type { Honour } from '../_lib/bgg.js';
import { blobUrl, storedRulebookPath, type BlobBase } from '../_lib/blobFiles.js';
import { isSafeCard, isSafePicture, isWebp } from '../_lib/scorePicture.js';
import { wishlistOf, wishlistReads, type WishlistGame } from './suggestions.js';

interface BggView {
  bggId: number;
  name: string;
  summary: string | null;
  weight: number | null;
  honours: Honour[];
}

type GameRow = typeof games.$inferSelect;

/** A collection game as answered. Shared columns are nullable in type, but the import fills them for the collection. */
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

/** An approved card as an answer gives it: a game's part, the card as JSON text. */
interface ApprovedCard {
  gameId: string;
  kind: string;
  body: string;
}

export interface GamesAnswer {
  wishlist: Array<WishlistGame & { art: Art | null; rulebooks: Array<ReturnType<typeof rulebookView>> }>;
  bgg: BggView[];
  collection: CollectionView[];
  scorePictures: Array<typeof scorePictures.$inferSelect>;
}

/** Rows grouped by their game's id, in the order they came. */
function byGame<T extends { gameId: string }>(rows: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const r of rows) grouped.set(r.gameId, [...(grouped.get(r.gameId) ?? []), r]);
  return grouped;
}

/** A rulebook's differences from the owner's box, kept only with both sides; else no field. */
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

/**
 * A rulebook as answered, at `site/rules/` if `in_site` else `rules/`: only files the indexing
 * run has hashed are linked. Text is never answered.
 */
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

/** The collection's tables as the answer's list; `booksOf` are every game's rulebooks. */
function collection(
  owned: GameRow[],
  subs: Array<typeof subGames.$inferSelect>,
  base: BlobBase | null,
  booksOf: Map<string, Array<typeof rulebooks.$inferSelect>>,
): CollectionView[] {
  const subsOf = byGame(subs);
  return owned.map((g) => ({
    id: g.id,
    status: g.status === 'arriving' ? 'ARRIVING' : 'OWNED',
    arriving: g.arriving,
    group: g.collectionGroup,
    name: g.name,
    players: g.players,
    minPlayers: g.minPlayers,
    maxPlayers: g.maxPlayers,
    // A moved game may lack a time; answer blank, as null would fail the whole query.
    dur: g.dur ?? '',
    minutes: g.minutes,
    short: g.short,
    description: g.description,
    keywords: g.keywords,
    video: g.video,
    // As `dur`: a row with none answers blank.
    image: g.image ?? '',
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

/** A painting `safe` to answer, never a drawing. One edited by hand may be neither. */
const isPainting = (image: string, safe = isSafePicture) => !image.startsWith('<') && safe(image);

/** Where Dominion's pictures are in `score_pictures`: "kingdom/Village", and "kingdom-card/Village" for the whole card. */
const KINGDOM = ['kingdom/', 'kingdom-card/'] as const;

/** The campaign pickers' pictures (public/campaign), by scene: "campaign/dcc/s1". */
const CAMPAIGN = 'campaign/';

export async function listCampaignPictures(
  deps: Pick<SuggestionsDeps, 'db'>,
  scene: string,
): Promise<Array<{ name: string; image: string }>> {
  if (!/^[a-z]+$/.test(scene)) return [];
  const folder = `${CAMPAIGN}${scene}/`;
  const db = await deps.db();
  const rows = await db
    .select()
    .from(scorePictures)
    .where(like(scorePictures.name, `${folder}%`))
    .orderBy(asc(scorePictures.name));
  return rows.filter((p) => isWebp(p.image)).map((p) => ({ name: p.name.slice(folder.length), image: p.image }));
}

/** Dominion's pictures, small or `whole`. The art isn't ours, so only paintings at the size shown are kept, never a drawing that scales. */
export async function listKingdomPictures(
  deps: Pick<SuggestionsDeps, 'db'>,
  whole = false,
): Promise<Array<{ name: string; image: string }>> {
  const db = await deps.db();
  const folder = KINGDOM[whole ? 1 : 0];
  const rows = await db
    .select()
    .from(scorePictures)
    .where(like(scorePictures.name, `${folder}%`))
    .orderBy(asc(scorePictures.name));
  return rows
    .filter((p) => isPainting(p.image, whole ? isSafeCard : isSafePicture))
    .map((p) => ({ name: p.name.slice(folder.length), image: p.image }));
}

/** What a piece's picture is named after, in `score_pictures`: "rules/catan/robber". */
const RULES = 'rules/';
/** The most pictures asked for at once: over twice what any game's rules name. */
const MOST_PIECES = 50;

/** The pictures of the pieces asked for (#836). */
export async function listRulePictures(
  deps: Pick<SuggestionsDeps, 'db'>,
  names: readonly string[],
): Promise<Array<{ name: string; image: string; dark: string | null }>> {
  const db = await deps.db();
  const rows = await db
    .select()
    .from(scorePictures)
    .where(
      inArray(
        scorePictures.name,
        names.slice(0, MOST_PIECES).map((n) => RULES + n),
      ),
    )
    .orderBy(asc(scorePictures.name));
  return rows
    .filter((p) => isPainting(p.image) && (p.dark === null || isPainting(p.dark)))
    .map((p) => ({ name: p.name.slice(RULES.length), image: p.image, dark: p.dark }));
}

export async function listGames(deps: Pick<SuggestionsDeps, 'db'>, base: BlobBase | null): Promise<GamesAnswer> {
  const db = await deps.db();
  // One batch: one round trip, and one view of the games, so a move can't list a game twice.
  const [wantedRows, notes, books, infos, awards, pictures, shelfRows, subs] = await db.batch([
    ...wishlistReads(db),
    db.select().from(rulebooks).orderBy(asc(rulebooks.position)),
    db.select().from(bggInfo),
    db.select().from(ownerAwards),
    db
      .select()
      .from(scorePictures)
      .where(and(...[...KINGDOM, RULES, CAMPAIGN].map((folder) => notLike(scorePictures.name, `${folder}%`))))
      .orderBy(asc(scorePictures.name)),
    db
      .select()
      .from(games)
      .where(inArray(games.status, ['owned', 'arriving']))
      .orderBy(asc(games.position)),
    db.select().from(subGames).orderBy(asc(subGames.position)),
  ]);
  const wanted = wishlistOf(wantedRows, notes);
  const booksOf = byGame(books);
  const shelf = collection(shelfRows, subs, base, booksOf);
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
  // Owner awards show even before BGG has been asked about an id (next production refresh).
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
    // One edited by hand may not be safe: its row then shows its name alone.
    scorePictures: pictures.filter((p) => isSafePicture(p.image) && (p.dark === null || isSafePicture(p.dark))),
  };
}

/** Every approved card, keyed `game`, or `game.part` for a part's (`card-deck.hearts`). */
export async function approvedCards(deps: Pick<SuggestionsDeps, 'db'>): Promise<ApprovedCard[]> {
  const db = await deps.db();
  // Only an approved card: a draft is the owner's alone (gameCards.ts).
  const approved = await db.select().from(gameCards).where(eq(gameCards.status, 'approved'));
  return approved.map((c) => ({
    gameId: c.part === '' ? c.gameId : `${c.gameId}.${c.part}`,
    kind: c.kind,
    body: JSON.stringify(c.body),
  }));
}
