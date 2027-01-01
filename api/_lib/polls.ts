import { must } from '../../shared/must.ts';
import { KEYWORD_IDS } from './limits.js';
import { timeLabel } from './timeLabel.js';

// A game night poll's (#291) input shapes, shared with tests: link id, game key,
// title, players and time wording.

/** A poll lasts this long, in days. */
export const POLL_DAYS = 7;

/** A poll's id: 16 hex characters, 64 random bits, and the whole link. */
export const POLL_ID_RE = /^[0-9a-f]{16}$/;

/** A game in a poll: an added game's `bgg:<id>`, or a shelf game's slug. */
export const POLL_KEY_RE = /^(?:bgg:[1-9][0-9]{0,8}|[a-z0-9][a-z0-9-]{0,63})$/;

/** Who stands in for the voters once anyone votes anonymously. */
const CAST = ['Miss Scarlett', 'Colonel Mustard', 'Mrs. White', 'Mr. Green', 'Mrs. Peacock', 'Professor Plum'] as const;

/** The character in a seat; past six they come round again with a number. */
export function aliasFor(seat: number): string {
  const name = must(CAST[seat % CAST.length]);
  return seat < CAST.length ? name : `${name} ${Math.floor(seat / CAST.length) + 1}`;
}

/** The most games the owner starts a poll with (friends can add more). */
export const POLL_GAMES_MAX = 40;

/** The filters a poll was made from: 0, [] and "" for any. */
export interface PollFilters {
  players: number;
  maxMins: number;
  exactMins: number;
  keywords: string[];
  search: string;
}

const NUMBER_MAX = 999;
const SEARCH_MAX = 80;
const KNOWN: ReadonlySet<string> = new Set(KEYWORD_IDS);

/** The filters to store, or null when nothing was narrowed; undefined when a value is out of range. */
export function cleanFilters(raw: PollFilters | null | undefined): PollFilters | null | undefined {
  if (!raw) return null;
  const { players, maxMins, exactMins } = raw;
  const numbers = [players, maxMins, exactMins];
  if (numbers.some((n) => !Number.isInteger(n) || n < 0 || n > NUMBER_MAX)) return undefined;
  const keywords = [...new Set(raw.keywords)];
  if (keywords.some((k) => !KNOWN.has(k))) return undefined;
  const search = Array.from(raw.search.replace(/\p{C}/gu, '').trim()).slice(0, SEARCH_MAX).join('');
  const narrowed = numbers.some((n) => n > 0) || keywords.length > 0 || search !== '';
  return narrowed ? { players, maxMins, exactMins, keywords, search } : null;
}

const IMAGE_MAX = 300_000;

/** A base64 JPEG as its bytes, or null for anything else or anything too big. */
export function jpegBytes(raw: string): Buffer | null {
  if (raw.length > IMAGE_MAX * 2 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
  const bytes = Buffer.from(raw, 'base64');
  const jpeg = bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return jpeg && bytes.length <= IMAGE_MAX ? bytes : null;
}

const TITLE_MAX = 60;
const TITLE_DEFAULT = 'Game night';

/** A title as one line without control or format characters, at most 60; "Game night" if empty. */
export function cleanTitle(raw: string): string {
  const one = raw.replace(/\p{C}/gu, '').trim();
  const cut = Array.from(one).slice(0, TITLE_MAX).join('').trim();
  return cut === '' ? TITLE_DEFAULT : cut;
}

/** "2–4", or "2" when the range is one number. */
export const playersText = (min: number, max: number): string => (min === max ? `${min}` : `${min}–${max}`);

/** A poll game's time as the collection's cards say it ("45 min", "1.5 hrs"), or "" when unknown (0). */
export const timeText = (mins: number): string => timeLabel(0, mins);

/** An added game's key from its BoardGameGeek id. */
export const bggKey = (id: number): string => `bgg:${id}`;
