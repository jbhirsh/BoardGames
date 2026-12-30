// What a game is saved with: its details, checked, and the rows and labels made from them. Also
// the reads of a game the other resolvers share.

import { games, bggInfo } from '../_db/schema.js';
import {
  type WishlistSection,
  WISHLIST_SECTION_IDS,
  PLAYERS_MAX,
  MINS_MAX,
  DESC_MAX,
  KEYWORD_IDS,
  NOTE_MAX,
  GAME_MIN,
  GAME_MAX,
} from '../_lib/limits.js';
import { ApiError } from './errors.js';
import { eq, ne } from 'drizzle-orm';
import { BGG_IMG_RE, type GameDetails, type BggItem, type LookupOutcome } from '../_lib/bgg.js';
import { timeLabel } from '../_lib/timeLabel.js';
import { checked as row, gameRow, bggInfoRow } from '../_db/validation.js';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { SLUG_RE } from '../_lib/slug.js';

const KW_MAX = 20;

export type GameRowType = typeof games.$inferSelect;

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Details a game is saved with: BGG's, previewed or looked up, or the owner's edits. */
export interface Details {
  bggId?: number;
  year?: number;
  min: number;
  max: number;
  mins: number;
  /** The short end of a playing time range; the same as `mins` for one number. */
  from: number;
  desc: string;
  kw: string[];
  img?: string;
  section?: WishlistSection;
  /** BGG's weight, which a preview brings back to keep in bgg_info. */
  weight?: number;
}

/**
 * A pick: the edition cover, downloaded, cut and stored within ART_BUDGET_MS from the
 * operation's start. A failed pick never falls back to the main image.
 */
export interface PickedArt {
  artPath: string;
  artHash: string;
  deadline: AbortSignal;
}

/** A new game's looked-up or previewed details, as `detailsFor` answers them. */
export interface Looked {
  details: Details | null;
  weight?: number;
  bggName?: string;
  item?: BggItem | null;
  lookup?: LookupOutcome;
}

export function validateGame(v: unknown): { ok: true; game: string } | { ok: false; error: string } {
  const game = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (game.length < GAME_MIN || game.length > GAME_MAX || /[\p{C}]/u.test(game)) {
    return { ok: false, error: `game must be ${GAME_MIN}–${GAME_MAX} characters` };
  }
  return { ok: true, game };
}

export const NOTE_ERROR = `note must be at most ${NOTE_MAX} characters`;

/** The note, whitespace collapsed; null if too long, has control characters or isn't a string. */
export function cleanNote(v: unknown): string | null {
  const note = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  return note.length > NOTE_MAX || /[\p{C}]/u.test(note) ? null : note;
}

export const isSection = (v: unknown): v is WishlistSection =>
  typeof v === 'string' && (WISHLIST_SECTION_IDS as readonly string[]).includes(v);

/** A validator's verdict, or its error as a 400. */
export function ok<T>(result: { ok: true; details: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new ApiError(400, result.error);
  return result.details;
}

/** A description as it is stored: trimmed, its whitespace collapsed. */
export const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');

/** A field's value, or the reason it is refused. */
type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const good = <T>(value: T): Checked<T> => ({ ok: true, value });
const bad = (error: string): Checked<never> => ({ ok: false, error });

const int = (v: unknown, lo: number, hi: number, fallback: number): number | null =>
  v === undefined ? fallback : typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

function numbersOf(base: Details, d: Record<string, unknown>) {
  const min = int(d.min, 1, PLAYERS_MAX, base.min);
  const max = int(d.max, 1, PLAYERS_MAX, base.max);
  const mins = int(d.mins, 0, MINS_MAX, base.mins);
  if (min === null || max === null || min > max)
    return bad(`players must be whole numbers from 1 to ${PLAYERS_MAX}, min at most max`);
  if (mins === null) return bad(`minutes must be a whole number from 0 to ${MINS_MAX}`);
  // A missing short end stays (at or under the long); a single time follows the long end.
  const from = int(d.from, 0, MINS_MAX, base.from === base.mins ? mins : Math.min(base.from, mins));
  if (from === null || from > mins) return bad('the shortest time can be at most the longest');
  return good({ min, max, mins, from });
}

function descOf(base: Details, raw: unknown): Checked<string> {
  if (raw === undefined) return good(base.desc);
  // Normalise first: the edit form's textarea sends newlines, which are
  // whitespace to collapse, not control characters to refuse.
  const clean = typeof raw === 'string' ? tidy(raw) : null;
  if (clean === null || clean.length > DESC_MAX || /[\p{C}]/u.test(clean))
    return bad(`description must be at most ${DESC_MAX} characters`);
  return good(clean);
}

const isKeyword = (k: unknown) => (KEYWORD_IDS as readonly unknown[]).includes(k);

function keywordsOf(base: Details, raw: unknown): Checked<string[]> {
  if (raw === undefined) return good(base.kw);
  if (!Array.isArray(raw) || raw.length > KW_MAX || !raw.every(isKeyword))
    return bad('keywords must be a short list of keyword ids');
  return good([...new Set(raw as string[])]);
}

function sectionOf(base: Details, raw: unknown): Checked<Details['section']> {
  if (raw === undefined) return good(base.section);
  if (raw === null) return good(undefined);
  return isSection(raw) ? good(raw) : bad('unknown wishlist type');
}

/** The owner's edits, validated field by field against what's stored. */
export function mergeDetails(
  base: Details,
  raw: unknown,
): { ok: true; details: Details } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'details must be an object' };
  const d = raw as Record<string, unknown>;
  const numbers = numbersOf(base, d);
  if (!numbers.ok) return numbers;
  const desc = descOf(base, d.desc);
  if (!desc.ok) return desc;
  const kw = keywordsOf(base, d.kw);
  if (!kw.ok) return kw;
  const section = sectionOf(base, d.type);
  if (!section.ok) return section;
  return {
    ok: true,
    details: { ...base, ...numbers.value, desc: desc.value, kw: kw.value, section: section.value },
  };
}

const IMG_MAX = 500;

const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** What a preview brings beyond an edit's fields, each with its rule and refusal, checked in order. */
const EXTRAS: [name: 'bggId' | 'year' | 'img' | 'section' | 'weight', valid: (v: unknown) => boolean, error: string][] =
  [
    ['bggId', (v) => isWhole(v) && v > 0, 'bggId must be a positive whole number'],
    ['year', (v) => isWhole(v) && Math.abs(v) <= 9999, 'year must be a whole number'],
    [
      'img',
      (v) => typeof v === 'string' && v.length <= IMG_MAX && BGG_IMG_RE.test(v),
      'img must be a BoardGameGeek image URL',
    ],
    ['section', isSection, 'unknown wishlist type'],
    ['weight', (v) => typeof v === 'number' && v >= 1 && v <= 5, 'weight must be from 1 to 5'],
  ];

const EMPTY: Details = { min: 1, max: PLAYERS_MAX, mins: 0, from: 0, desc: '', kw: [] };

/**
 * Previewed details sent back with add or approval, so no second lookup. Owner-sent, so trusted
 * for source but held to edit rules.
 */
export function previewedDetails(raw: unknown): { ok: true; details: Details } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'details must be an object' };
  const fields: Record<string, unknown> = { ...raw };
  const { bggId, year, img, section, weight } = fields;
  delete fields.section;
  delete fields.weight;
  const merged = mergeDetails(EMPTY, fields);
  if (!merged.ok) return merged;
  const extras = { bggId, year, img, section, weight };
  const wrong = EXTRAS.find(([name, valid]) => extras[name] != null && !valid(extras[name]));
  if (wrong) return { ok: false, error: wrong[2] };
  const given = Object.fromEntries(Object.entries(extras).filter(([, value]) => value != null));
  return { ok: true, details: { ...merged.details, ...given } };
}

// RPGs keep no BGG id: numbered apart, it could read as another game's.
export const fromLookup = (d: GameDetails): Details => ({
  ...(d.rpg ? {} : { bggId: d.bggId }),
  ...(d.year === undefined ? {} : { year: d.year }),
  min: d.min,
  max: d.max,
  mins: d.mins,
  from: d.mins,
  desc: d.desc,
  kw: d.kw,
  ...(d.img === undefined ? {} : { img: d.img }),
  section: d.section,
});

/** The short end of a time label ("1–2 hrs" is 60), or the long end if only one. */
export function minutesFrom(dur: string | null, mins: number): number {
  const m = /^(\d+(?:\.\d+)?)\s*[–-]\s*\d+(?:\.\d+)?\s*(min|hrs?)/.exec(dur ?? '');
  return m ? Math.round(Number(m[1]) * (m[2] === 'min' ? 1 : 60)) : mins;
}

/** A playing time as a card says it (timeLabel), none when unknown. */
export const durLabel = (from: number, mins: number): string | null => timeLabel(from, mins) || null;

/** What a card shows for players: "2–4", "3+" for 99, none when unknown. */
export function playersLabel(min: number, max: number): string {
  if (max >= PLAYERS_MAX) return `${min}+`;
  return min === max ? String(min) : `${min}–${max}`;
}

/** A game's row from its details, for a game added on the site. */
export function gameFrom({
  id,
  name,
  source,
  suggestedBy,
  details,
  at,
  art,
}: {
  id: string;
  name: string;
  source: 'friend' | 'owner';
  suggestedBy: string | null;
  details: Details | null;
  at: number;
  art?: Pick<PickedArt, 'artPath' | 'artHash'> | null;
}): typeof games.$inferInsert {
  const d = details ?? EMPTY;
  const known = !!details;
  return row(
    gameRow,
    {
      id,
      name,
      status: 'wanted',
      source,
      suggestedBy,
      players: known ? playersLabel(d.min, d.max) : null,
      minPlayers: d.min,
      maxPlayers: d.max,
      dur: known ? durLabel(0, d.mins) : null,
      minutes: d.mins,
      description: d.desc,
      keywords: d.kw,
      section: d.section ?? null,
      image: d.img ?? null,
      bggId: d.bggId ?? null,
      year: d.year ?? null,
      ...(art ? { artPath: art.artPath, artHash: art.artHash } : {}),
      createdAt: at,
    },
    `${name}'s row`,
  );
}

/** `bgg_info` for a game BGG found, written (or refreshed) with its row. */
function infoFrom(
  bggId: number,
  name: string,
  weight: number | undefined,
  item: BggItem | null | undefined,
  at: number,
): typeof bggInfo.$inferInsert {
  // BGG's extras never block saving the game: what's past the table's
  // bounds is cut to them, not refused.
  const honours = (item?.honours ?? [])
    .filter((h) => h.name.trim() && h.result.trim())
    .slice(0, 200)
    .map((h) => ({ name: h.name.slice(0, 200), year: h.year, result: h.result.slice(0, 40) }));
  return row(
    bggInfoRow,
    {
      bggId,
      name: name.slice(0, 200),
      summary: item?.summary?.slice(0, 300) ?? null,
      honours,
      weight: weight ?? null,
      // A row BGG's site didn't answer for stays oldest, so the next
      // build's refresh fills it first.
      fetchedAt: item ? at : 0,
    },
    `${name}'s BoardGameGeek data`,
  );
}

/** Where a game is, as the owner is told it ("Root is on the wishlist"). */
export const PLACES = {
  wanted: 'on the wishlist',
  arriving: 'on its way',
  owned: 'in our collection',
  removed: 'taken off the list',
} as const;

/** A game by id in an `allowed` status, else a 404 or 409 saying where it is. */
export async function loadGame(
  db: LibSQLDatabase,
  id: unknown,
  allowed: readonly GameRowType['status'][] = ['wanted'],
): Promise<GameRowType> {
  const which = gameId(id);
  const [found] = await db.select().from(games).where(eq(games.id, which));
  return checkedGame(found, allowed);
}

/** `id` as a game's id, else a 400. */
export function gameId(id: unknown): string {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) throw new ApiError(400, 'invalid id');
  return id;
}

/** The game read, if it is there in an `allowed` status, else a 404 or 409 saying where it is. */
export function checkedGame(found: GameRowType | undefined, allowed: readonly GameRowType['status'][]): GameRowType {
  if (!found) throw new ApiError(404, 'game not found');
  if (!allowed.includes(found.status)) {
    // Wishlist calls keep saying so; multi-place calls say where the game is now.
    const where = allowed.length === 1 && allowed[0] === 'wanted' ? 'not on the wishlist' : PLACES[found.status];
    throw new ApiError(409, `${found.name} is ${where}`);
  }
  return found;
}

/** A game other than `exceptId` already listing this name, not counting removed ones. */
export async function listedAs(db: LibSQLDatabase, game: string, exceptId?: string): Promise<GameRowType | undefined> {
  const listed = await db.select().from(games).where(ne(games.status, 'removed'));
  return listed.find((g) => g.id !== exceptId && normalize(g.name) === normalize(game));
}

/** The refusal of a name `dup` already has: it's in our collection, or on the wishlist (`where` words it). */
export function alreadyListed(dup: GameRowType, where: 'list' | 'wishlist'): ApiError {
  const place = dup.status === 'owned' || dup.status === 'arriving' ? 'in our collection' : `on the ${where}`;
  return new ApiError(409, `${dup.name} is already ${place}`);
}

/** The statements that keep BGG's data for a new game: an insert, or a refresh of the row already there. */
export function saveInfo(db: Pick<LibSQLDatabase, 'insert'>, name: string, saved: Looked, at: number) {
  const bggId = saved.details?.bggId;
  if (bggId === undefined) return null;
  const info = infoFrom(bggId, saved.bggName ?? name, saved.weight, saved.item, at);
  // Only BGG's name replaces a stored one, never the typed one over it.
  const update: Partial<typeof bggInfo.$inferInsert> = saved.bggName ? { name: saved.bggName } : {};
  if (saved.item) Object.assign(update, { summary: info.summary, honours: info.honours, fetchedAt: info.fetchedAt });
  if (info.weight != null) update.weight = info.weight;
  const insert = db.insert(bggInfo).values(info);
  return Object.keys(update).length === 0
    ? insert.onConflictDoNothing({ target: bggInfo.bggId })
    : insert.onConflictDoUpdate({ target: bggInfo.bggId, set: update });
}
