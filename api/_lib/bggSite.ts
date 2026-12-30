// BoardGameGeek's undocumented site API, tokenless, for what XML lacks: summaries, honors
// (`geekitems`) and weight (`dynamicinfo`). Never throws; failures yield null. Also BGG text
// decoding.
//
// Imports nothing of the app's own: plain Node scripts load it.

/** What a lookup fetches with: `fetch`, or a fake in tests. */
import { trimEndOf } from '../../shared/trim.ts';
import { stripTags as withoutTags } from '../../shared/markup.ts';
import { must } from '../../shared/must.ts';

export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<{ status: number; text(): Promise<string> }>;

// BGG double-encodes the description, so decode twice.
export function decodeEntities(s: string): string {
  return decodeOnce(decodeOnce(s));
}

const codePoint = (n: number, raw: string) => (n <= 0x10ffff ? String.fromCodePoint(n) : raw);

// The named entities BGG's descriptions use: typographic punctuation and
// symbols here, accented letters by DIACRITIC below. Any other name is left
// as written.
const NAMED: Record<string, string> = {
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  bull: '•',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  prime: '′',
  Prime: '″',
  iexcl: '¡',
  iquest: '¿',
  shy: '\u00ad',
  trade: '™',
  copy: '©',
  reg: '®',
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  minus: '−',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  sup2: '²',
  sup3: '³',
  euro: '€',
  pound: '£',
  cent: '¢',
  sect: '§',
  aelig: 'æ',
  AElig: 'Æ',
  oelig: 'œ',
  OElig: 'Œ',
  oslash: 'ø',
  Oslash: 'Ø',
  szlig: 'ß',
  eth: 'ð',
  ETH: 'Ð',
  thorn: 'þ',
  THORN: 'Þ',
};

// `&eacute;` is "e" plus a combining acute accent, composed into "é".
const DIACRITIC: Record<string, string> = {
  grave: '\u0300',
  acute: '\u0301',
  circ: '\u0302',
  tilde: '\u0303',
  uml: '\u0308',
  ring: '\u030a',
  cedil: '\u0327',
  caron: '\u030c',
};

function named(raw: string, name: string): string {
  if (Object.hasOwn(NAMED, name)) return must(NAMED[name]);
  const m = /^([a-zA-Z])([a-z]+)$/.exec(name);
  const mark = m && Object.hasOwn(DIACRITIC, must(m[2])) ? DIACRITIC[must(m[2])] : undefined;
  const composed = m && mark ? (m[1] + mark).normalize('NFC') : '';
  return composed.length === 1 ? composed : raw;
}

// One pass, so `&amp;rsquo;` becomes `&rsquo;` here and `’` on the next.
function decodeOnce(s: string): string {
  return s
    .replace(/&#(\d+);/g, (raw: string, n: string) => codePoint(Number(n), raw))
    .replace(/&#x([0-9a-f]+);/gi, (raw: string, h: string) => codePoint(parseInt(h, 16), raw))
    .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, named);
}

// Anchored on whitespace so `name=` never matches inside `friendlyname=`.
export function attr(tag: string, name: string): string | undefined {
  const start = `${name}="`;
  for (let at = tag.indexOf(start); at !== -1; at = tag.indexOf(start, at + 1)) {
    if (at > 0 && !/\s/.test(must(tag[at - 1]))) continue;
    const end = tag.indexOf('"', at + start.length);
    return end === -1 ? undefined : tag.slice(at + start.length, end);
  }
  return undefined;
}

// Repeated until nothing changes, so removing one tag can't leave another
// (`<scr<b>ipt>`) behind.
function stripTags(s: string): string {
  let previous: string;
  do {
    previous = s;
    s = withoutTags(s);
  } while (s !== previous);
  return s;
}

/**
 * BGG's description as plain text, collapsed. Over `max`, cut to whole sentences, or else at a
 * word with an ellipsis.
 */
export function cleanText(raw: string, max: number): string {
  // Control and format characters (soft hyphens, zero-width joiners) go, as edits refuse them.
  // Block tags separate words; inline ones vanish (italic titles), avoiding "Inkwell ,".
  const text = stripTags(decodeEntities(raw).replace(/<\/?(?:br|p|div|li|ul|ol|h[1-6])\b[^>]*>/gi, ' '))
    .replace(/(?!\s)\p{C}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  // Split after sentence punctuation followed by whitespace, so decimals
  // like "2.0" stay whole.
  let out = '';
  for (const sentence of text.split(/(?<=[.!?])\s/)) {
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length > max) break;
    out = next;
  }
  return out || text.slice(0, max - 1).replace(/\s\S*$/, '') + '…';
}

/** BGG's weight to two places, or null when unrated or outside 1 to 5. */
export function weightOf(avg: unknown, votes: unknown): number | null {
  const weight = Number(avg);
  if (!(Number(votes) > 0) || !(weight >= 1 && weight <= 5)) return null;
  return Math.round(weight * 100) / 100;
}

/**
 * An honor as BGG lists it: award, year and placing. `Winner` is a win; single-tier awards have
 * no word and read as one.
 */
export interface Honour {
  name: string;
  year: number | null;
  result: string;
  /** True for one the owner added by hand (`owner_awards`), the only kind the owner edits. */
  own?: boolean;
}

/** What may part an award's name from the result after it. */
const SEPARATOR = /[\s:–-]/;

/** The results BGG ends an honour's name with, longest first so "Special Mention" isn't read as "Mention". */
const RESULTS = [
  'Honorable Mention',
  'Special Mention',
  'Recommended',
  'Runner-up',
  'Inductee',
  'Finalist',
  'Nominee',
  'Winner',
];

/**
 * Splits an honor's name into award, year and result (a leading year; a final result word,
 * `Nth Place`, `d'Argent`, `de Bronze`). Without one it's a single-tier win. Never throws.
 */
export function parseHonour(raw: string): Honour {
  let rest = raw.replace(/\s+/g, ' ').trim();
  let year: number | null = null;
  const y = /^(\d{4}) (.*)/.exec(rest);
  if (y) {
    year = Number(y[1]);
    rest = must(y[2]);
  }
  const lower = rest.toLowerCase();
  const word = RESULTS.find((r) => lower.endsWith(` ${r.toLowerCase()}`) || lower === r.toLowerCase());
  if (word) return { name: trimEndOf(rest.slice(0, rest.length - word.length), SEPARATOR) || rest, year, result: word };
  const place = /\b(\d+)(?:st|nd|rd|th) Place$/i.exec(rest);
  if (place) {
    const name = trimEndOf(rest.slice(0, place.index), SEPARATOR) || rest;
    return { name, year, result: `${place[1]}${ordinal(Number(place[1]))} Place` };
  }
  if (/ d['’]Argent$/i.test(rest)) return { name: rest, year, result: '2nd Place' };
  if (/ de Bronze$/i.test(rest)) return { name: rest, year, result: '3rd Place' };
  return { name: rest, year, result: 'Winner' };
}

function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

/** What BGG's site has for a game that its XML API doesn't. */
export interface BggItem {
  /** BGG's primary name, when it gave one. */
  name?: string;
  /** BGG's one-line summary, absent when it has none. */
  summary?: string;
  honours: Honour[];
}

/** BGG's site API, which answers by id with no token (geekitems, dynamicinfo). */
const SITE = 'https://api.geekdo.com/api';

/** A JSON answer from BGG's site API within the deadline, or undefined for any failure. */
async function siteJson(fetchLike: FetchLike, url: string, deadline: number): Promise<unknown> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return undefined;
  try {
    const r = await fetchLike(url, { signal: AbortSignal.timeout(remaining) });
    if (r.status !== 200) return undefined;
    return JSON.parse(await r.text()) as unknown;
  } catch {
    return undefined;
  }
}

const record = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

/**
 * A game's summary (cleaned, at most 300 characters) and honors from `geekitems`, or null when
 * it didn't answer properly.
 */
export async function fetchBggItem(
  bggId: number,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
): Promise<BggItem | null> {
  const body = await siteJson(
    fetchLike,
    `${SITE}/geekitems?objectid=${bggId}&objecttype=thing&nosession=1`,
    Date.now() + budgetMs,
  );
  const item = record(record(body)?.item);
  if (!item) return null;
  const short = typeof item.short_description === 'string' ? cleanText(item.short_description, 300) : '';
  const links = record(item.links)?.boardgamehonor;
  const honours = Array.isArray(links)
    ? (links as unknown[])
        .map((l) => record(l)?.name)
        .filter((n): n is string => typeof n === 'string' && n.trim() !== '')
        .map((n) => parseHonour(decodeEntities(n)))
    : [];
  const name = typeof item.name === 'string' ? decodeEntities(item.name.trim()) : undefined;
  return { ...(name ? { name } : {}), ...(short ? { summary: short } : {}), honours };
}

/** The item ids of an RPG family (`/rpg/<id>`) in BGG's order, or null. */
export async function fetchRpgFamilyItems(
  familyId: number,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
): Promise<number[] | null> {
  const body = await siteJson(
    fetchLike,
    `${SITE}/geekitems?objectid=${familyId}&objecttype=rpg&nosession=1`,
    Date.now() + budgetMs,
  );
  const items = record(record(record(body)?.item)?.links)?.rpgitem;
  if (!Array.isArray(items)) return null;
  return (items as unknown[]).map((l) => Number(record(l)?.objectid)).filter((n) => Number.isInteger(n) && n > 0);
}

/** A game's `dynamicinfo` weight: a number, null when unrated, undefined when BGG didn't answer. */
export async function fetchBggWeight(
  bggId: number,
  fetchLike: FetchLike = fetch,
  budgetMs = 6000,
): Promise<number | null | undefined> {
  const body = await siteJson(
    fetchLike,
    `${SITE}/dynamicinfo?objectid=${bggId}&objecttype=thing`,
    Date.now() + budgetMs,
  );
  const stats = record(record(record(body)?.item)?.stats);
  if (!stats) return undefined;
  return weightOf(stats.avgweight, stats.numweights);
}

/** BGG's XML API, which needs a registered token. */
const XML_API = 'https://boardgamegeek.com/xmlapi2';

/** A name as BGG's spelling is compared with a typed one: case, spacing and punctuation aside. */
export const normName = (s: string) =>
  decodeEntities(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * BGG's spelling of `typed`: an exact hit differing only in case or punctuation, or null. One
 * search, never failing: a suggestion waits on it.
 */
export async function bggSpelling(
  typed: string,
  token: string | undefined,
  fetchLike: FetchLike = fetch,
  budgetMs = 3000,
): Promise<string | null> {
  if (!token) return null;
  const target = normName(typed);
  if (!target) return null;
  const url = `${XML_API}/search?type=boardgame,boardgameexpansion&exact=1&query=${encodeURIComponent(typed)}`;
  let r: Awaited<ReturnType<FetchLike>>;
  try {
    r = await fetchLike(url, { signal: AbortSignal.timeout(budgetMs), headers: { Authorization: `Bearer ${token}` } });
    if (r.status !== 200) return null;
    const names = [...(await r.text()).matchAll(/<name\b[^>]*\bvalue="([^"]*)"/g)].map((m) =>
      decodeEntities(must(m[1])),
    );
    return names.find((n) => normName(n) === target) ?? null;
  } catch {
    return null;
  }
}
