// BoardGameGeek, for a game's details on approve or add.
//
// - XML API 2 (bearer token), read with regexes rather than a parser: players, time,
//   description, weight, categories and mechanics.
// - BGG's site, tokenless, for summary and honors (bggSite.ts): failures never cost a lookup;
//   the refresh fills them later.

import { inferSection } from './section.js';
import { DESC_MAX, MINS_MAX, PLAYERS_MAX, type WishlistSection } from './limits.js';
import {
  attr,
  cleanText,
  decodeEntities,
  fetchBggItem,
  fetchRpgFamilyItems,
  normName,
  weightOf,
  type FetchLike,
  type Honour,
} from './bggSite.js';

export type { BggItem, FetchLike, Honour } from './bggSite.js';
export { bggSpelling, fetchBggItem, fetchRpgFamilyItems, fetchBggWeight, parseHonour } from './bggSite.js';

export interface GameDetails {
  bggId: number;
  name: string;
  year?: number;
  min: number;
  max: number;
  /** Typical playing time in minutes (BGG's playingtime, else the max of the range). */
  mins: number;
  /** Short plain-text description, first couple of sentences. */
  desc: string;
  /** Keyword ids the app knows, derived from BGG ranks, categories and mechanics. */
  kw: string[];
  /** Box-art thumbnail URL on BGG's image CDN, when the entry has one. */
  img?: string;
  /** The community's weight, 1 (light) to 5 (heavy), when anyone has rated it. */
  weight?: number;
  /** BGG's categories and mechanics as it names them, which the section rule reads. */
  categories: string[];
  mechanics: string[];
  /** The wishlist section its players, weight, categories and mechanics put it under (section.ts). */
  section: WishlistSection;
  /** BGG's one-line summary (geekitems), when it has one and answered. */
  summary?: string;
  /** Its honours (geekitems), absent when that didn't answer. */
  honours?: Honour[];
  /** True for an RPG (`rpgitem`), numbered apart from board games; its id is never stored. */
  rpg?: true;
}

/**
 * Box art must be BGG's image CDN, including details the owner sends back, so pages never load
 * images from elsewhere.
 */
export const BGG_IMG_RE = /^https:\/\/cf\.geekdo-images\.com\/\S+$/;

/** BGG's description as plain text, collapsed and cut to whole sentences within DESC_MAX. */
export const cleanDescription = (raw: string, max = DESC_MAX): string => cleanText(raw, max);

const BASE = 'https://boardgamegeek.com/xmlapi2';

// BGG label -> app keyword id. Ranks come from <rank name="…">, categories and
// mechanics from <link type="boardgamecategory|boardgamemechanic" value="…">.
const RANK_KW: Record<string, string> = {
  strategygames: 'strategy',
  familygames: 'family',
  partygames: 'party',
  thematic: 'thematic',
  abstracts: 'abstract',
  cgs: 'card-game',
  childrensgames: 'family',
};
const LINK_KW: Record<string, string> = {
  'Party Game': 'party',
  'Card Game': 'card-game',
  'Word Game': 'word',
  Bluffing: 'bluffing',
  Deduction: 'deduction',
  Negotiation: 'negotiation',
  'Abstract Strategy': 'abstract',
  'Action / Dexterity': 'active',
  'Mature / Adult': 'adult',
  "Children's Game": 'family',
  'Cooperative Game': 'cooperative',
  'Team-Based Game': 'team',
  'Deck, Bag, and Pool Building': 'deck-building',
  'Real-Time': 'quick-play',
};

/** The first `<name value="…">` that holds a whole number. */
function tagNumber(tags: readonly string[], name: string): number | undefined {
  for (const tag of tags) {
    if (!tag.startsWith(`<${name}`) || /[\w-]/.test(tag.charAt(name.length + 1))) continue;
    const value = attr(tag, 'value');
    if (value !== undefined && /^\d+$/.test(value)) return Number(value);
  }
  return undefined;
}

/** An entry's categories and mechanics, and the keywords they and its ranks mean. */
function traitsOf(xml: string) {
  const kw = new Set<string>();
  const categories: string[] = [];
  const mechanics: string[] = [];
  for (const tag of xml.match(/<rank\b[^>]*>/g) ?? []) {
    const name = attr(tag, 'name');
    const value = attr(tag, 'value');
    if (name && RANK_KW[name] && value && value !== 'Not Ranked') kw.add(RANK_KW[name]);
  }
  for (const tag of xml.match(/<link\b[^>]*>/g) ?? []) {
    const type = attr(tag, 'type');
    const value = attr(tag, 'value');
    if (!value || (type !== 'boardgamecategory' && type !== 'boardgamemechanic')) continue;
    const label = decodeEntities(value);
    (type === 'boardgamecategory' ? categories : mechanics).push(label);
    const mapped: string | undefined = LINK_KW[label];
    if (mapped) kw.add(mapped);
  }
  return { kw, categories, mechanics };
}

/** Parse a `/thing?id=…&stats=1` response into details. Exported for tests. */
export function parseThing(xml: string): GameDetails | null {
  const idMatch = /<item[^>]*\bid="(\d+)"/.exec(xml);
  if (!idMatch) return null;
  const primaryTag = xml.match(/<name\b[^>]*>/g)?.find((t) => attr(t, 'type') === 'primary');
  const primary = primaryTag ? attr(primaryTag, 'value') : undefined;
  const tags = xml.match(/<[A-Za-z][^>]*>/g) ?? [];
  const num = (name: string) => tagNumber(tags, name);
  // BGG writes 0 for unknown, and 999 players or 720+ minutes past an entry's limits, so those are capped.
  const lo = num('minplayers') || 1;
  const max = Math.min(PLAYERS_MAX, Math.max(lo, num('maxplayers') || lo));
  const min = Math.min(lo, max);
  const playing = Math.min(MINS_MAX, num('playingtime') || num('maxplaytime') || num('minplaytime') || 0);
  const year = num('yearpublished') || undefined;
  const descRaw = /<description>([\s\S]*?)<\/description>/.exec(xml)?.[1] ?? '';
  const thumb = decodeEntities(/<thumbnail>([^<]*)<\/thumbnail>/.exec(xml)?.[1]?.trim() ?? '');
  const img = BGG_IMG_RE.test(thumb) ? thumb : undefined;

  const { kw, categories, mechanics } = traitsOf(xml);
  if (playing > 0 && playing <= 15) kw.add('quick-play');
  const weight = weightOf(
    /<averageweight\b[^>]*value="([^"]*)"/.exec(xml)?.[1],
    /<numweights\b[^>]*value="([^"]*)"/.exec(xml)?.[1],
  );

  const rpg = /<item[^>]*\btype="rpgitem"/.test(xml);
  return {
    bggId: Number(idMatch[1]),
    ...(rpg ? { rpg: true as const } : {}),
    name: primary ? decodeEntities(primary) : '',
    year,
    min,
    max,
    mins: playing,
    desc: cleanDescription(descRaw),
    kw: [...kw],
    img,
    ...(weight === null ? {} : { weight }),
    categories,
    mechanics,
    section: inferSection({ max, weight: weight ?? undefined, categories, mechanics }),
  };
}

const norm = normName;

/** One search hit that fits what was typed. */
export interface SearchMatch {
  id: number;
  name: string;
  year?: number;
}

/**
 * Hits whose name matches (ignoring case and punctuation): whole names, else before a colon.
 * Several can share a name, so it's a list and the owner picks. None beats another game's data.
 */
export function searchMatches(xml: string, wanted: string): SearchMatch[] {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/g) ?? [];
  const target = norm(wanted);
  if (!target) return [];
  const named = items.flatMap((item) => {
    const id = Number(attr(item, 'id') ?? NaN);
    if (!Number.isInteger(id)) return [];
    const name = decodeEntities(/<name[^>]*value="([^"]*)"/.exec(item)?.[1] ?? '');
    const year = Number(/<yearpublished[^>]*value="(\d+)"/.exec(item)?.[1]) || undefined;
    return [{ id, name, year, full: norm(name), beforeColon: norm(name.split(':')[0] ?? '') }];
  });
  // A game BGG lists once for each of its names (an alternate name spelled the same) is one game.
  const pick = (hits: typeof named) =>
    hits
      .filter((h, i) => hits.findIndex((o) => o.id === h.id) === i)
      .map(({ id, name, year }) => ({ id, name, ...(year ? { year } : {}) }));
  const exact = named.filter((n) => n.full === target);
  if (exact.length > 0) return pick(exact);
  return pick(named.filter((n) => n.beforeColon === target && n.full.startsWith(target)));
}

const RETRY_MS = 1500;

/**
 * Why a lookup ended: `no-match`, `no-token` (never called), `refused` (401/403) or
 * `unavailable` (errors, or 202s past budget). `ambiguous` lists several games to pick.
 */
export type LookupResult =
  | { outcome: 'found'; details: GameDetails }
  | { outcome: 'ambiguous'; matches: GameDetails[] }
  | { outcome: 'no-match' }
  | { outcome: 'no-token' }
  | { outcome: 'refused'; status: number }
  | { outcome: 'unavailable'; cause?: unknown };

export type LookupOutcome = LookupResult['outcome'];

type Fetched =
  { ok: true; body: string } | { ok: false; result: Extract<LookupResult, { outcome: 'refused' | 'unavailable' }> };

/** One GET within the overall deadline. BGG answers 202 while it queues a request; one short retry covers it. */
async function get(fetchLike: FetchLike, url: string, deadline: number, token: string): Promise<Fetched> {
  const unavailable = (cause?: unknown): Fetched => ({
    ok: false,
    result: { outcome: 'unavailable', ...(cause === undefined ? {} : { cause }) },
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return unavailable();
    let r: Awaited<ReturnType<FetchLike>>;
    try {
      r = await fetchLike(url, {
        signal: AbortSignal.timeout(remaining),
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      // A network failure, or the timeout signal firing.
      return unavailable(err);
    }
    if (r.status === 200) return { ok: true, body: await r.text() };
    if (r.status === 401 || r.status === 403) return { ok: false, result: { outcome: 'refused', status: r.status } };
    if (r.status !== 202 || deadline - Date.now() <= RETRY_MS) return unavailable();
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  return unavailable();
}

/** The most games a name can offer the owner to pick from. */
const MATCHES_MAX = 5;

/** One game's details by id, with summary and honors; an RPG gets neither, as its id means nothing there. */
async function detailsOf(
  id: number,
  token: string,
  fetchLike: FetchLike,
  deadline: number,
  rpg: boolean,
): Promise<LookupResult> {
  // The summary and honours come from BGG's site API, alongside: a failure
  // there leaves them out, never the game.
  const [thing, item] = await Promise.all([
    get(fetchLike, `${BASE}/thing?id=${id}${rpg ? '&type=rpgitem' : '&stats=1'}`, deadline, token),
    rpg ? Promise.resolve(null) : fetchBggItem(id, fetchLike, deadline - Date.now()),
  ]);
  if (!thing.ok) return thing.result;
  const details = parseThing(thing.body);
  if (!details) return { outcome: 'no-match' };
  return {
    outcome: 'found',
    details: item ? { ...details, ...(item.summary ? { summary: item.summary } : {}), honours: item.honours } : details,
  };
}

/** What each search of one lookup shares. */
interface Search {
  name: string;
  token: string;
  fetchLike: FetchLike;
  deadline: number;
}

/** The hits to offer, or the answer that ends the lookup: a search BGG didn't answer. */
type Hits = { hits: (SearchMatch & { rpg: boolean })[] } | { result: LookupResult };

const BOARD_SEARCH = 'boardgame,boardgameexpansion';

const searchFor = ({ token, fetchLike, deadline }: Search, types: string, query: string) =>
  get(fetchLike, `${BASE}/search?type=${types}&query=${query}`, deadline, token);

/** Board games of exactly that name, else a role-playing game of it. */
async function exactHits(search: Search): Promise<Hits> {
  const q = encodeURIComponent(search.name);
  const { token, fetchLike, deadline } = search;
  const exact = await get(fetchLike, `${BASE}/search?type=${BOARD_SEARCH}&exact=1&query=${q}`, deadline, token);
  if (!exact.ok && exact.result.outcome === 'refused') return { result: exact.result };
  let hits = exact.ok ? searchMatches(exact.body, search.name) : [];
  if (hits.length === 0) {
    // The loose search covers a failed exact one, so it decides "no match" versus "no answer".
    const loose = await searchFor(search, BOARD_SEARCH, q);
    if (!loose.ok) return { result: loose.result };
    hits = searchMatches(loose.body, search.name);
  }
  if (hits.length > 0) return { hits: hits.map((h) => ({ ...h, rpg: false })) };
  // Only now try a role-playing game (not covered by board game search), so shared names stay board games.
  const rpgs = await searchFor(search, 'rpgitem', q);
  if (!rpgs.ok) return { result: rpgs.result };
  return { hits: searchMatches(rpgs.body, search.name).map((h) => ({ ...h, rpg: true })) };
}

/** Names starting as the typed one does, which catches a slip at its end. */
async function prefixHits(search: Search): Promise<Hits> {
  const words = norm(search.name).split(' ');
  if (words.length < 3) return { hits: [] };
  const prefix = words.slice(0, Math.max(2, Math.ceil(words.length / 2))).join(' ');
  const q = encodeURIComponent(prefix);
  const [boards, rpgs] = await Promise.all([searchFor(search, BOARD_SEARCH, q), searchFor(search, 'rpgitem', q)]);
  if (!boards.ok) return { result: boards.result };
  if (!rpgs.ok) return { result: rpgs.result };
  const starting = (xml: string, rpg: boolean) =>
    parseSearchItems(xml)
      .filter((h) => norm(h.name).startsWith(prefix))
      .map((h) => ({ ...h, rpg }));
  return { hits: [...starting(boards.body, false), ...starting(rpgs.body, true)] };
}

async function nameHits(search: Search, similar: boolean): Promise<Hits> {
  const exact = await exactHits(search);
  if ('result' in exact || exact.hits.length > 0 || !similar) return exact;
  return prefixHits(search);
}

/**
 * Looks a game up by name within `budgetMs` (serverless limit). Without a token, returns
 * `no-token`. Same names give `ambiguous`, never the first. `similar` also offers prefix
 * matches, catching slips.
 */
export async function lookupGame(
  name: string,
  token: string | undefined,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
  similar = false,
): Promise<LookupResult> {
  if (!token) return { outcome: 'no-token' };
  const deadline = Date.now() + budgetMs;
  const found = await nameHits({ name, token, fetchLike, deadline }, similar);
  if ('result' in found) return found.result;
  // Offer the newest when too many; others can be reached by pasting their id.
  const newest = found.hits.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, MATCHES_MAX);
  return offerEach(
    newest.map((h) => ({ id: h.id, rpg: h.rpg })),
    token,
    fetchLike,
    deadline,
  );
}

/**
 * Reads each item, answering like a name lookup. One that fails fails the lookup, as offering
 * others could attach the wrong edition. Empty items are skipped.
 */
async function offerEach(
  items: { id: number; rpg: boolean }[],
  token: string,
  fetchLike: FetchLike,
  deadline: number,
): Promise<LookupResult> {
  const all = await Promise.all(items.map((i) => detailsOf(i.id, token, fetchLike, deadline, i.rpg)));
  const failed = all.find((r) => r.outcome !== 'found' && r.outcome !== 'no-match');
  if (failed) return failed;
  const found = all.flatMap((r) => (r.outcome === 'found' ? [r.details] : []));
  const [only, ...others] = found;
  if (!only) return { outcome: 'no-match' };
  return others.length === 0 ? { outcome: 'found', details: only } : { outcome: 'ambiguous', matches: found };
}

/** Details by BGG id (`rpg` for RPGs), with a name lookup's outcomes, never `ambiguous`. */
export async function lookupById(
  id: number,
  token: string | undefined,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
  rpg = false,
): Promise<LookupResult> {
  if (!token) return { outcome: 'no-token' };
  return detailsOf(id, token, fetchLike, Date.now() + budgetMs, rpg);
}

/**
 * A role-playing family's items (`/rpg/<id>`): the first `MATCHES_MAX` from BGG's tokenless
 * site API, each read as usual.
 */
export async function lookupRpgFamily(
  id: number,
  token: string | undefined,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
): Promise<LookupResult> {
  if (!token) return { outcome: 'no-token' };
  const deadline = Date.now() + budgetMs;
  const listed = await fetchRpgFamilyItems(id, fetchLike, budgetMs);
  if (listed === null) return { outcome: 'unavailable' };
  return offerEach(
    listed.slice(0, MATCHES_MAX).map((i) => ({ id: i, rpg: true })),
    token,
    fetchLike,
    deadline,
  );
}

/** One game in a poll's search: what BGG has, enough to pick it by. */
interface PollSearchHit {
  id: number;
  name: string;
  year?: number;
  min: number;
  max: number;
  mins: number;
  /** BGG's description, cleaned to a short plain-text run. */
  desc: string;
  img?: string;
}

/** Every `<item>` of a search answer: id, name, year (board games only). */
export function parseSearchItems(xml: string): SearchMatch[] {
  return (xml.match(/<item\b[\s\S]*?<\/item>/g) ?? []).flatMap((item) => {
    const id = Number(attr(item, 'id') ?? NaN);
    if (!Number.isInteger(id) || id < 1) return [];
    const name = decodeEntities(/<name[^>]*value="([^"]*)"/.exec(item)?.[1] ?? '');
    if (!name) return [];
    const year = Number(/<yearpublished[^>]*value="(\d+)"/.exec(item)?.[1]) || undefined;
    return [{ id, name, ...(year ? { year } : {}) }];
  });
}

/** A `/thing` answer for several ids, read one item at a time. */
export function parseThings(xml: string): GameDetails[] {
  return (xml.match(/<item\b[\s\S]*?<\/item>/g) ?? []).flatMap((item) => {
    const details = parseThing(item);
    return details ? [details] : [];
  });
}

/** The most results one poll search shows. */
const POLL_HITS_MAX = 10;

export type PollSearchResult =
  { outcome: 'found'; hits: PollSearchHit[] } | Exclude<LookupResult, { outcome: 'found' | 'ambiguous' }>;

/**
 * A friend's search: boardgames by name, then one `thing` call for the first ten, for photo,
 * players, time and description.
 */
export async function searchGames(
  query: string,
  token: string | undefined,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
): Promise<PollSearchResult> {
  if (!token) return { outcome: 'no-token' };
  const deadline = Date.now() + budgetMs;
  const found = await get(
    fetchLike,
    `${BASE}/search?type=boardgame&query=${encodeURIComponent(query)}`,
    deadline,
    token,
  );
  if (!found.ok) return found.result;
  const items = parseSearchItems(found.body).slice(0, POLL_HITS_MAX);
  if (items.length === 0) return { outcome: 'no-match' };
  const things = await get(fetchLike, `${BASE}/thing?id=${items.map((i) => i.id).join(',')}`, deadline, token);
  if (!things.ok) return things.result;
  const byId = new Map(parseThings(things.body).map((d) => [d.bggId, d]));
  const hits = items.flatMap((i) => {
    const d = byId.get(i.id);
    return d?.name
      ? [
          {
            id: i.id,
            name: d.name,
            ...(d.year ? { year: d.year } : i.year ? { year: i.year } : {}),
            min: d.min,
            max: d.max,
            mins: d.mins,
            desc: d.desc,
            ...(d.img ? { img: d.img } : {}),
          },
        ]
      : [];
  });
  return hits.length === 0 ? { outcome: 'no-match' } : { outcome: 'found', hits };
}
