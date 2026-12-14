// BoardGameGeek, for a game's details when the owner approves or adds it.
//
// - The search and the `thing` lookup are BGG's documented XML API 2, which
//   needs a registered token (sent as a bearer header); the XML is small
//   enough to read with a few targeted regexes rather than a parser
//   dependency. `thing` with stats gives players, time, the description,
//   the weight, and the categories and mechanics the keywords and the
//   section (section.ts) come from.
// - BGG's site answers by id with no token for the summary and honours
//   (bggSite.ts, asked beside `thing`): a failure there never costs a
//   lookup: the game is still found, and the summary and honours wait for
//   the next refresh (scripts/bgg-refresh.ts).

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
  /**
   * True for a role-playing game (BGG's `rpgitem`), whose id is numbered apart
   * from board games': it is never stored, so no board game is mistaken for it.
   */
  rpg?: true;
}

/**
 * Box art an entry can show: BGG's image CDN only. The lookup keeps no
 * other thumbnail, and details the owner sends back are held to it, so the
 * site and the emailed pages never load an image from anywhere else.
 */
export const BGG_IMG_RE = /^https:\/\/cf\.geekdo-images\.com\/\S+$/;

/**
 * BGG's whole description as plain text: entities decoded, markup and
 * control characters gone, whitespace collapsed, and shortened to the whole
 * sentences that fit DESC_MAX.
 */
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

/** Parse a `/thing?id=…&stats=1` response into details. Exported for tests. */
export function parseThing(xml: string): GameDetails | null {
  const idMatch = /<item[^>]*\bid="(\d+)"/.exec(xml);
  if (!idMatch) return null;
  const primaryTag = xml.match(/<name\b[^>]*>/g)?.find((t) => attr(t, 'type') === 'primary');
  const primary = primaryTag ? attr(primaryTag, 'value') : undefined;
  const tags = xml.match(/<[A-Za-z][^>]*>/g) ?? [];
  const num = (name: string) => {
    for (const tag of tags) {
      if (!tag.startsWith(`<${name}`) || /[\w-]/.test(tag.charAt(name.length + 1))) continue;
      const value = attr(tag, 'value');
      if (value !== undefined && /^\d+$/.test(value)) return Number(value);
    }
    return undefined;
  };
  // BGG writes value="0" for fields it doesn't know, so 0 means unset.
  // It also lists some party games for 999 players and some campaigns at
  // 720 minutes or more, past what an entry holds, so those are capped.
  const lo = num('minplayers') || 1;
  const max = Math.min(PLAYERS_MAX, Math.max(lo, num('maxplayers') || lo));
  const min = Math.min(lo, max);
  const playing = Math.min(MINS_MAX, num('playingtime') || num('maxplaytime') || num('minplaytime') || 0);
  const year = num('yearpublished') || undefined;
  const descRaw = /<description>([\s\S]*?)<\/description>/.exec(xml)?.[1] ?? '';
  const thumb = decodeEntities(/<thumbnail>\s*([^<]*?)\s*<\/thumbnail>/.exec(xml)?.[1] ?? '');
  const img = BGG_IMG_RE.test(thumb) ? thumb : undefined;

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
 * Every search hit whose name matches what was typed, ignoring case and
 * punctuation: the whole-name matches, or, with none, those matching the part
 * before a colon ("Ticket to Ride: Europe" for "ticket to ride europe"). A
 * whole-name match anywhere in the list beats a before-the-colon one, so
 * "wingspan" resolves to Wingspan even when an expansion is listed first.
 * Several games can share a name (Container has three), which is why this is
 * a list: the caller asks the owner. None means no details: attributing
 * another game's data would be worse than none.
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
 * Why a lookup came back the way it did, so the owner hears about a miss
 * instead of finding an empty card: `no-match` (BGG answered, nothing fits
 * the name), `no-token` (BGG_API_TOKEN unset, so BGG was never called),
 * `refused` (BGG answered 401 or 403 to the token), `unavailable` (an
 * error status, a network failure, or 202s until the budget ran out) and
 * `ambiguous` (several games have the name: their details, for the owner to
 * pick from).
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

/**
 * One game's details by id, with its summary and honours from BGG's site
 * beside them. A role-playing game (`rpg`) is another kind of entry: its
 * id means nothing to the board games' site API, so it has no summary or
 * honours.
 */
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

/**
 * Look a game up by name within `budgetMs` overall (the caller runs inside a
 * serverless function with its own limit), saying why when it finds
 * nothing. BGG answers 401 to a request without a token, so with none set
 * this returns `no-token` without calling it at all. Several games with the
 * name come back as `ambiguous`, never as the first of them. With `similar`
 * (the owner's preview, where she picks), a long name nothing has exactly
 * also offers the games whose names start with its first words, so a slip in
 * the last ones ("Role Player Game" for "Role Playing Game") still finds them.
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
  const q = encodeURIComponent(name);
  const exact = await get(
    fetchLike,
    `${BASE}/search?type=boardgame,boardgameexpansion&exact=1&query=${q}`,
    deadline,
    token,
  );
  if (!exact.ok && exact.result.outcome === 'refused') return exact.result;
  let hits = exact.ok ? searchMatches(exact.body, name) : [];
  if (hits.length === 0) {
    // The loose search also catches what a failed exact search would have,
    // so its answer decides between "no match" and "BGG didn't answer".
    const loose = await get(fetchLike, `${BASE}/search?type=boardgame,boardgameexpansion&query=${q}`, deadline, token);
    if (!loose.ok) return loose.result;
    hits = searchMatches(loose.body, name);
  }
  let rpg = false;
  if (hits.length === 0) {
    // No board game has the name: a role-playing game (BGG's rpgitem, which
    // its board game search doesn't cover) may. Only asked then, so a name
    // both have stays the board game.
    const rpgs = await get(fetchLike, `${BASE}/search?type=rpgitem&query=${q}`, deadline, token);
    if (!rpgs.ok) return rpgs.result;
    hits = searchMatches(rpgs.body, name);
    rpg = true;
  }
  let tagged = hits.map((h) => ({ ...h, rpg }));
  const words = norm(name).split(' ');
  if (tagged.length === 0 && similar && words.length >= 3) {
    const prefix = words.slice(0, Math.max(2, Math.ceil(words.length / 2))).join(' ');
    const q2 = encodeURIComponent(prefix);
    const [boards, rpgs] = await Promise.all([
      get(fetchLike, `${BASE}/search?type=boardgame,boardgameexpansion&query=${q2}`, deadline, token),
      get(fetchLike, `${BASE}/search?type=rpgitem&query=${q2}`, deadline, token),
    ]);
    if (!boards.ok) return boards.result;
    if (!rpgs.ok) return rpgs.result;
    const starting = (xml: string, isRpg: boolean) =>
      parseSearchItems(xml)
        .filter((h) => norm(h.name).startsWith(prefix))
        .map((h) => ({ ...h, rpg: isRpg }));
    tagged = [...starting(boards.body, false), ...starting(rpgs.body, true)];
  }
  // The newest games are offered when there are more than fit; the rest can
  // still be reached by pasting their id.
  const newest = tagged.sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, MATCHES_MAX);
  const all = await Promise.all(newest.map((h) => detailsOf(h.id, token, fetchLike, deadline, h.rpg)));
  // A game that didn't answer is not "the one there is": offering the others
  // alone could attach the wrong edition, so the lookup fails as BGG's. One
  // BGG has nothing in (an empty item) is skipped: there is no such game.
  const failed = all.find((r) => r.outcome !== 'found' && r.outcome !== 'no-match');
  if (failed) return failed;
  const found = all.flatMap((r) => (r.outcome === 'found' ? [r.details] : []));
  const [only, ...others] = found;
  if (!only) return { outcome: 'no-match' };
  if (others.length === 0) return { outcome: 'found', details: only };
  return { outcome: 'ambiguous', matches: found };
}

/** A game's details by BGG id (`rpg`: a role-playing game's), with the same outcomes as a lookup by name (never `ambiguous`). */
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
 * The items of a role-playing line (BGG's `/rpg/<id>` page, a family), offered
 * to pick from: its first `MATCHES_MAX` in the order BGG's site API (which
 * needs no token) lists them, each read as any role-playing item is.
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
  const ids = listed.slice(0, MATCHES_MAX);
  const all = await Promise.all(ids.map((i) => detailsOf(i, token, fetchLike, deadline, true)));
  const failed = all.find((r) => r.outcome !== 'found' && r.outcome !== 'no-match');
  if (failed) return failed;
  const found = all.flatMap((r) => (r.outcome === 'found' ? [r.details] : []));
  const [only, ...others] = found;
  if (!only) return { outcome: 'no-match' };
  return others.length === 0 ? { outcome: 'found', details: only } : { outcome: 'ambiguous', matches: found };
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

/** Every `<item>` of a search answer, with its BGG id, name and year (boardgames only: the search asks for no other type). */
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
 * What a friend's search for a game of their own finds: BGG's search for
 * boardgames by name, then one `thing` call for the first ten, so each hit
 * has its photo, players, time and description to be picked by. The same
 * outcomes as a lookup, `no-match` for no hits.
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
