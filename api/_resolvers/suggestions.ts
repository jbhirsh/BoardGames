// Friends' game suggestions and the owner's wishlist, in the API's database
// (#290's part 2b): Query.pendingSuggestions, previewGame, previewBggId, emailedSuggestion;
// Mutation.suggestGame, decideSuggestion, addGame, editGame. The
// resolvers (index.ts) check the owner's session and JSON where an
// operation is the owner's, and call these.
//
// suggestGame validates a suggestion, spells it as BoardGameGeek does when
// the two differ only in case, spacing or punctuation (one quick search,
// which a slow or failed BGG never holds up), stores it as `pending`, then
// emails the owner links to the approve and deny pages. A send that fails
// (or passes its timeout) marks it `unsent`, so the suggester can retry; it
// still shows in the owner's queue, and the owner can decide it there. With
// no Resend configuration it answers 503 rather than store a suggestion the
// owner would never see.
//
// The emailed links carry only the suggestion's id. Their pages read it
// (emailedSuggestion) and change nothing, as mail link-scanners follow
// every URL, and only for a signed-in owner: the owner's session is the one
// thing that decides a suggestion, from the page's button or the site's
// queue alike. Both look the game up (read-only; previewEmailed, previewGame)
// and show what BoardGameGeek has.
//
// Several BoardGameGeek games can share a name (Container has three), so a
// lookup by name that finds more than one is `ambiguous`, never the first of
// them: a preview lists them for the owner to pick from, and an approval or
// add with no picked details is refused (409 `AMBIGUOUS`, the suggestion left
// waiting) rather than guess (#367). The owner can also move a game to another BGG entry (editGame's
// `details.bgg`, an id or game link): its players, time, description, art
// and year replace the stored ones, except what the same edit changed, and
// its weight and honours are stored with it.
//
// A decision is one conditional UPDATE … WHERE status IN ('pending',
// 'unsent') … RETURNING, in a transaction with what an approval writes, so
// a double-pressed button, or the email's page and the site at once,
// decides it once and the other answers 409 with what it became. An
// approval (or an owner's add) puts a `games` row on the wishlist, filed
// under the section BoardGameGeek's players, weight, categories and
// mechanics give it (section.ts), and keeps what BGG says about it in
// `bgg_info`. The lookup runs first, outside the transaction: a miss, an
// outage or no token still approves, with the details empty. With no
// BGG_API_TOKEN, BGG isn't called at all, and that or BGG refusing the token
// goes to Sentry as an error, so a missing token can't pass for "no match".
// The owner hears it too: the previews, the add and the approval answer
// with the lookup's outcome, which the pages put into words.
//
// Every game on the wishlist can be edited (editGame), whether it was
// written into the site, suggested or added; removing one, from here, Coming
// Soon or the collection, deletes it (removal.ts), and its suggestion becomes
// `removed`. Duplicates are checked against every game but those an earlier
// Remove left as `removed` rows, by name with case, spacing and punctuation
// ignored. Every function takes { db, mailer, baseUrl, lookup,
// spelling, item } so tests pass fakes, and refuses with an ApiError.

import { parseArrives } from '../_lib/arrives.js';
import { inferGroup, inferSectionFromEdit } from '../_lib/section.js';
import * as Sentry from '@sentry/node';
import { randomBytes } from 'node:crypto';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { reportError } from '../_lib/sentry.js';
import { parseBggRef } from '../_lib/bggId.js';
import { BGG_IMG_RE, type BggItem, type GameDetails, type LookupOutcome, type LookupResult } from '../_lib/bgg.js';
import { ArtFailure, type ArtDeps } from '../_lib/boxArt.js';
import { artPath, contentHash, type FileStoreDeps } from '../_lib/blobFiles.js';
import { parsePick, type BoxArtPick } from '../_lib/boxArtPick.js';
import type { Cover, CoversResult } from '../_lib/editions.js';
import {
  DESC_MAX,
  GAME_MAX,
  GAME_MIN,
  KEYWORD_IDS,
  MINS_MAX,
  NAME_RE,
  NOTE_MAX,
  PLAYERS_MAX,
  SHORT_MAX,
  WISHLIST_SECTION_IDS,
  type WishlistSection,
} from '../_lib/limits.js';
import { SLUG_RE, freeSlug, isSuggestionId, slugOfName } from '../_lib/slug.js';
import { button, escapeHtml, mailLayout, type Mail, type Mailer } from '../_lib/mail.js';
import { bggInfo, games, suggestions } from '../_db/schema.js';
import { bggInfoRow, checked as row, gameRow, suggestionRow } from '../_db/validation.js';
import { ApiError } from './errors.js';
import { awardStatements, bggHonours, checkedAwards, type OwnAward } from './awards.js';
import { timeLabel } from '../_lib/timeLabel.js';

const KW_MAX = 20;

type SuggestionStatus = (typeof suggestions.$inferSelect)['status'];
const DECIDABLE = ['pending', 'unsent'] as const;
const decidable = (s: SuggestionStatus) => s === 'pending' || s === 'unsent';

/** A suggestion as the API answers it. */
export interface Suggestion {
  id: string;
  game: string;
  name: string;
  note: string;
  status: SuggestionStatus;
  createdAt: number;
  decidedAt?: number;
  /** Who put it on the list: a friend's suggestion, or the owner directly. */
  source: 'friend' | 'owner';
}

type GameRowType = typeof games.$inferSelect;

/** A wishlist game as the API answers it: its row, with the note of the suggestion it came from. */
export type WishlistGame = GameRowType & { note: string };

export interface SuggestionsDeps {
  db: () => Promise<LibSQLDatabase>;
  /** Fills in a game's details on approval, or says why not; null skips it. */
  lookup?: ((name: string, similar?: boolean) => Promise<LookupResult>) | null;
  /** One game's details by BGG id (an edit moving a game to another entry, or a pasted id's preview); null skips it. */
  lookupById?: ((bggId: number, rpg?: boolean) => Promise<LookupResult>) | null;
  /** The items of a role-playing line (a pasted `/rpg/` link) to pick from; null skips it. */
  lookupFamily?: ((familyId: number) => Promise<LookupResult>) | null;
  /** BGG's spelling of a typed name, or null for none or any failure (bggSpelling, which never throws); null skips it. */
  spelling?: ((name: string) => Promise<string | null>) | null;
  /**
   * BGG's summary and honours by id, for an add with previewed details, or
   * null for any failure (fetchBggItem, which never throws); null skips it.
   */
  item?: ((bggId: number) => Promise<BggItem | null>) | null;
  /**
   * Fetches a game's box art into the Blob store when a move needs it
   * (moves.ts, api/_lib/boxArt.ts); null where no store is configured, which
   * refuses such a move.
   */
  art?: ArtDeps | null;
  /**
   * The covers BoardGameGeek lists for a game's editions (editions.ts), within
   * `signal`, for the box art picker and for checking a pick against them;
   * null skips it, and a pick is then refused.
   */
  covers?: ((bggId: number, signal: AbortSignal) => Promise<CoversResult>) | null;
  /**
   * Deletes a removed game's files from the Blob store (removal.ts); null
   * where no store is configured, or on a deployment other than production
   * (api/_api.ts), which leaves them.
   */
  files?: FileStoreDeps | null;
  /** null when email isn't configured: suggestions are then refused, never lost silently. */
  mailer: Mailer | null;
  /** Absolute origin the emailed links point at; only consulted when sending. */
  baseUrl: () => string;
  now?: () => number;
  randomId?: () => string;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const view = (s: typeof suggestions.$inferSelect): Suggestion => ({
  id: s.id,
  game: s.gameName,
  name: s.name,
  note: s.note,
  status: s.status,
  createdAt: s.createdAt,
  ...(s.decidedAt == null ? {} : { decidedAt: s.decidedAt }),
  source: s.source,
});

/** Details a game is saved with: BGG's, previewed or looked up, or the owner's edits. */
interface Details {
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

const isSection = (v: unknown): v is WishlistSection =>
  typeof v === 'string' && (WISHLIST_SECTION_IDS as readonly string[]).includes(v);

/** A validator's verdict, or its error as a 400. */
function ok<T>(result: { ok: true; details: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new ApiError(400, result.error);
  return result.details;
}

/** A description as it is stored: trimmed, its whitespace collapsed. */
const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');

/** The owner's edits, validated field by field against what's stored. */
function mergeDetails(base: Details, raw: unknown): { ok: true; details: Details } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'details must be an object' };
  const d = raw as Record<string, unknown>;
  const int = (v: unknown, lo: number, hi: number, fallback: number): number | null =>
    v === undefined ? fallback : typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null;
  const min = int(d.min, 1, PLAYERS_MAX, base.min);
  const max = int(d.max, 1, PLAYERS_MAX, base.max);
  const mins = int(d.mins, 0, MINS_MAX, base.mins);
  if (min === null || max === null || min > max)
    return { ok: false, error: `players must be whole numbers from 1 to ${PLAYERS_MAX}, min at most max` };
  if (mins === null) return { ok: false, error: `minutes must be a whole number from 0 to ${MINS_MAX}` };
  // Left out, the short end stays (kept at or under the long one), and a single time follows the long end.
  const from = int(d.from, 0, MINS_MAX, base.from === base.mins ? mins : Math.min(base.from, mins));
  if (from === null || from > mins) return { ok: false, error: 'the shortest time can be at most the longest' };
  let desc = base.desc;
  if (d.desc !== undefined) {
    // Normalise first: the edit form's textarea sends newlines, which are
    // whitespace to collapse, not control characters to refuse.
    const clean = typeof d.desc === 'string' ? tidy(d.desc) : null;
    if (clean === null || clean.length > DESC_MAX || /[\p{C}]/u.test(clean))
      return { ok: false, error: `description must be at most ${DESC_MAX} characters` };
    desc = clean;
  }
  let kw = base.kw;
  if (d.kw !== undefined) {
    if (
      !Array.isArray(d.kw) ||
      d.kw.length > KW_MAX ||
      !d.kw.every((k: unknown) => (KEYWORD_IDS as readonly unknown[]).includes(k))
    )
      return { ok: false, error: 'keywords must be a short list of keyword ids' };
    kw = [...new Set(d.kw as string[])];
  }
  let section = base.section;
  if (d.type !== undefined) {
    if (d.type !== null && !isSection(d.type)) return { ok: false, error: 'unknown wishlist type' };
    section = d.type === null ? undefined : d.type;
  }
  return { ok: true, details: { ...base, min, max, mins, from, desc, kw, section } };
}

const IMG_MAX = 500;
const EMPTY: Details = { min: 1, max: PLAYERS_MAX, mins: 0, from: 0, desc: '', kw: [] };

/**
 * Details the owner previewed, sent back with an add or an approval so the
 * game isn't looked up twice. Only the owner can send them, so where they
 * came from is trusted, but they're held to an edit's rules, and the fields
 * an edit can't set (BGG id, year, box art, the inferred section) to their
 * own shapes.
 */
function previewedDetails(raw: unknown): { ok: true; details: Details } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'details must be an object' };
  const fields: Record<string, unknown> = { ...raw };
  const { bggId, year, img, section, weight } = fields;
  delete fields.section;
  delete fields.weight;
  const merged = mergeDetails(EMPTY, fields);
  if (!merged.ok) return merged;
  if (bggId != null && !(typeof bggId === 'number' && Number.isInteger(bggId) && bggId > 0)) {
    return { ok: false, error: 'bggId must be a positive whole number' };
  }
  if (year != null && !(typeof year === 'number' && Number.isInteger(year) && Math.abs(year) <= 9999)) {
    return { ok: false, error: 'year must be a whole number' };
  }
  if (img != null && !(typeof img === 'string' && img.length <= IMG_MAX && BGG_IMG_RE.test(img))) {
    return { ok: false, error: 'img must be a BoardGameGeek image URL' };
  }
  if (section != null && !isSection(section)) return { ok: false, error: 'unknown wishlist type' };
  if (weight != null && !(typeof weight === 'number' && weight >= 1 && weight <= 5)) {
    return { ok: false, error: 'weight must be from 1 to 5' };
  }
  return {
    ok: true,
    details: {
      ...merged.details,
      ...(bggId == null ? {} : { bggId }),
      ...(year == null ? {} : { year }),
      ...(img == null ? {} : { img }),
      ...(section == null ? {} : { section }),
      ...(weight == null ? {} : { weight }),
    },
  };
}

// A role-playing game keeps no BGG id: BGG numbers those apart from board
// games, so the id could be read as another game's (a link, its art, a refresh).
const fromLookup = (d: GameDetails): Details => ({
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

/** The short end of a playing time label ("30–45 min" is 30, "1–2 hrs" is 60), or the long end when it names one number. */
function minutesFrom(dur: string | null, mins: number): number {
  const m = /^(\d+(?:\.\d+)?)\s*[–-]\s*\d+(?:\.\d+)?\s*(min|hrs?)/.exec(dur ?? '');
  return m ? Math.round(Number(m[1]) * (m[2] === 'min' ? 1 : 60)) : mins;
}

/** A playing time as a card says it (timeLabel), none when unknown. */
const durLabel = (from: number, mins: number): string | null => timeLabel(from, mins) || null;

/** What a card shows for players: "2–4", "3+" for 99, none when unknown. */
function playersLabel(min: number, max: number): string {
  if (max >= PLAYERS_MAX) return `${min}+`;
  return min === max ? String(min) : `${min}–${max}`;
}

/** A game's row from its details, for a game added on the site. */
function gameFrom(
  id: string,
  name: string,
  source: 'friend' | 'owner',
  suggestedBy: string | null,
  details: Details | null,
  at: number,
  art?: Pick<PickedArt, 'artPath' | 'artHash'> | null,
): typeof games.$inferInsert {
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

function approvalMail(s: Suggestion, approveUrl: string, denyUrl: string): Mail {
  const note = s.note ? `<p style="margin:0 0 16px;color:#6E6E73">“${escapeHtml(s.note)}”</p>` : '';
  return {
    subject: `Game suggestion: ${s.game} (from ${s.name})`,
    html: mailLayout(
      `<h2 style="margin:0 0 6px">${escapeHtml(s.game)}</h2>
<p style="margin:0 0 16px;color:#6E6E73">Suggested by <strong>${escapeHtml(s.name)}</strong></p>
${note}
<p style="margin:0 0 20px">Sign in on the site to decide; these links open the page, which asks you to confirm.</p>
${button(approveUrl, 'Approve', '#0071E3')}${button(denyUrl, 'Deny', '#6E6E73')}`,
      'Only the owner, signed in, can decide a suggestion.',
    ),
  };
}

/** A suggestion by id: a malformed id is a 400, a missing one a 404. */
async function loadSuggestion(db: LibSQLDatabase, id: unknown, missing = 'suggestion not found') {
  if (typeof id !== 'string' || !SLUG_RE.test(id) || !isSuggestionId(id)) throw new ApiError(400, 'invalid id');
  const [found] = await db.select().from(suggestions).where(eq(suggestions.id, id));
  if (!found) throw new ApiError(404, missing);
  return found;
}

/** Where a game is, as the owner is told it ("Root is on the wishlist"). */
export const PLACES = {
  wanted: 'on the wishlist',
  arriving: 'on its way',
  owned: 'in our collection',
  removed: 'taken off the list',
} as const;

/**
 * A game by id, for an owner's edit, removal or move: one of `allowed`
 * statuses, or a 404 / 409 saying where it is instead.
 */
export async function loadGame(
  db: LibSQLDatabase,
  id: unknown,
  allowed: readonly GameRowType['status'][] = ['wanted'],
): Promise<GameRowType> {
  if (typeof id !== 'string' || !SLUG_RE.test(id)) throw new ApiError(400, 'invalid id');
  const [found] = await db.select().from(games).where(eq(games.id, id));
  if (!found) throw new ApiError(404, 'game not found');
  if (!allowed.includes(found.status)) {
    // The wishlist's own calls keep saying so; a call that takes several places says where the
    // game is now, taken off the list included.
    const where = allowed.length === 1 && allowed[0] === 'wanted' ? 'not on the wishlist' : PLACES[found.status];
    throw new ApiError(409, `${found.name} is ${where}`);
  }
  return found;
}

/**
 * The game, other than `exceptId`, already listing this name: any not taken
 * off the list, the collection's (on the shelf or on its way) included.
 */
async function listedAs(db: LibSQLDatabase, game: string, exceptId?: string): Promise<GameRowType | undefined> {
  const listed = await db.select().from(games).where(ne(games.status, 'removed'));
  return listed.find((g) => g.id !== exceptId && normalize(g.name) === normalize(game));
}

/** The refusal of a name `dup` already has: it's in our collection, or on the wishlist (`where` words it). */
function alreadyListed(dup: GameRowType, where: 'list' | 'wishlist'): ApiError {
  const place = dup.status === 'owned' || dup.status === 'arriving' ? 'in our collection' : `on the ${where}`;
  return new ApiError(409, `${dup.name} is already ${place}`);
}

/**
 * Run the BoardGameGeek lookup; never throws. A missing or refused token is
 * the owner's to fix and would otherwise read as "no match" on every game,
 * so it goes to Sentry as an error naming BGG_API_TOKEN (never its value).
 * A failure with an exception behind it (network, timeout, a throwing
 * lookup) is captured too; a plain miss is not an error.
 */
async function lookUp(deps: SuggestionsDeps, game: string, similar = false): Promise<LookupResult | null> {
  const { lookup } = deps;
  if (!lookup) return null;
  return reported(await attempt(() => (similar ? lookup(game, true) : lookup(game))));
}

/** `lookUp`'s by-id twin, for an edit or a pasted id; the same reports. */
async function lookUpId(deps: SuggestionsDeps, bggId: number, rpg: boolean): Promise<LookupResult | null> {
  const { lookupById } = deps;
  if (!lookupById) return null;
  return reported(await attempt(() => (rpg ? lookupById(bggId, true) : lookupById(bggId))));
}

/** A lookup's result, a throw turned into `unavailable` with its cause. */
async function attempt(run: () => Promise<LookupResult>): Promise<LookupResult> {
  try {
    return await run();
  } catch (err) {
    return { outcome: 'unavailable', cause: err };
  }
}

/** Reports a lookup that failed for a reason the owner can fix, and passes it on. */
async function reported(result: LookupResult): Promise<LookupResult> {
  if (result.outcome === 'no-token') {
    await reportError(
      'suggestions: BoardGameGeek lookup skipped',
      new Error('BGG_API_TOKEN is not set, so BoardGameGeek lookups are skipped and new wishlist games get no details'),
    );
  } else if (result.outcome === 'refused') {
    await reportError(
      'suggestions: BoardGameGeek lookup refused',
      new Error(`BoardGameGeek refused BGG_API_TOKEN (HTTP ${result.status}), so new wishlist games get no details`),
    );
  } else if (result.outcome === 'unavailable' && result.cause !== undefined) {
    Sentry.captureException(result.cause);
    console.error('suggestions: BoardGameGeek lookup failed', result.cause);
  }
  return result;
}

/** BGG's summary and honours for previewed details, best effort: an outage leaves them for the refresh. */
async function itemFor(deps: SuggestionsDeps, bggId: number | undefined): Promise<BggItem | null> {
  if (bggId === undefined || !deps.item) return null;
  return deps.item(bggId);
}

/**
 * What a new game is saved with: the previewed details (`given`, null for
 * none), or, with none given, what a lookup of `game` finds now, with how
 * it went. Previewed details bring their own section and weight; their
 * summary and honours are asked of BGG's site by id.
 */
async function detailsFor(
  deps: SuggestionsDeps,
  game: string,
  given: Details | null | undefined,
): Promise<{
  details: Details | null;
  weight?: number;
  bggName?: string;
  item?: BggItem | null;
  lookup?: LookupOutcome;
}> {
  if (given !== undefined) {
    const item = await itemFor(deps, given?.bggId);
    return { details: given, weight: given?.weight, bggName: item?.name, item };
  }
  const result = await lookUp(deps, game);
  // Never a guess between games that share the name: the suggestion stays
  // as it is until the owner picks one (the sheet previews, then sends it).
  if (result?.outcome === 'ambiguous') {
    throw new ApiError(409, `BoardGameGeek has several games called ${game}: look it up and choose the one you mean`, {
      code: 'AMBIGUOUS',
    });
  }
  if (result?.outcome !== 'found') return { details: null, lookup: result?.outcome };
  const d = result.details;
  const item = d.honours ? { ...(d.summary ? { summary: d.summary } : {}), honours: d.honours } : null;
  return { details: fromLookup(d), weight: d.weight, bggName: d.name, item, lookup: 'found' };
}

/** The statements that keep BGG's data for a new game: an insert, or a refresh of the row already there. */
function saveInfo(
  db: Pick<LibSQLDatabase, 'insert'>,
  name: string,
  saved: Awaited<ReturnType<typeof detailsFor>>,
  at: number,
) {
  const bggId = saved.details?.bggId;
  if (bggId === undefined) return null;
  const info = infoFrom(bggId, saved.bggName ?? name, saved.weight, saved.item, at);
  // Only BGG's own name replaces a stored one: the typed name stands in
  // for a new row, never over the spelling BGG already gave this id.
  const update: Partial<typeof bggInfo.$inferInsert> = saved.bggName ? { name: saved.bggName } : {};
  if (saved.item) Object.assign(update, { summary: info.summary, honours: info.honours, fetchedAt: info.fetchedAt });
  if (info.weight != null) update.weight = info.weight;
  const insert = db.insert(bggInfo).values(info);
  return Object.keys(update).length === 0
    ? insert.onConflictDoNothing({ target: bggInfo.bggId })
    : insert.onConflictDoUpdate({ target: bggInfo.bggId, set: update });
}

/** How long BoardGameGeek has to list a game's covers for the picker, at most. */
const COVERS_MS = 6000;

/** What boxArtCovers answers: why there are no covers, or the covers. */
export interface CoversAnswer {
  outcome: CoversResult['outcome'];
  covers: Cover[];
}

/**
 * The covers the owner may pick `bggId`'s box art from (editions.ts); never
 * throws for BoardGameGeek's side: a missing or refused token goes to Sentry
 * as the lookups do, and any failure answers `unavailable`.
 */
export async function boxArtCovers(deps: SuggestionsDeps, bggId: number): Promise<CoversAnswer> {
  if (!Number.isSafeInteger(bggId) || bggId <= 0) throw new ApiError(400, 'bggId must be a positive whole number');
  const result = await coversOf(deps, bggId, AbortSignal.timeout(COVERS_MS));
  return { outcome: result.outcome, covers: result.outcome === 'found' ? result.covers : [] };
}

/** deps.covers' answer, a throw turned into `unavailable`, the owner-fixable ones reported. */
async function coversOf(deps: SuggestionsDeps, bggId: number, signal: AbortSignal): Promise<CoversResult> {
  if (!deps.covers) return { outcome: 'unavailable' };
  let result: CoversResult;
  try {
    result = await deps.covers(bggId, signal);
  } catch (cause) {
    result = { outcome: 'unavailable', cause };
  }
  if (result.outcome === 'no-token') {
    await reportError(
      'suggestions: BoardGameGeek covers skipped',
      new Error('BGG_API_TOKEN is not set, so the box art picker has no covers'),
    );
  } else if (result.outcome === 'refused') {
    await reportError(
      'suggestions: BoardGameGeek covers refused',
      new Error(`BoardGameGeek refused BGG_API_TOKEN (HTTP ${result.status}), so the box art picker has no covers`),
    );
  } else if (result.outcome === 'unavailable' && result.cause !== undefined) {
    Sentry.captureException(result.cause);
    console.error('suggestions: BoardGameGeek covers failed', result.cause);
  }
  return result;
}

/** The pick the owner sent, cleaned: none for an absent or null one, a 400 for one out of range. */
function pickOf(raw: unknown): BoxArtPick | null {
  if (raw === undefined || raw === null) return null;
  const pick = parsePick(raw);
  if (pick === null) throw new ApiError(400, 'art must be a cover id with zoom, x and y each from 0 to 1');
  return pick;
}

/**
 * A pick being made: the owner's cover found among the game's editions,
 * downloaded, cut as framed and put in the store, all within one deadline
 * (boxArt.ts's ART_BUDGET_MS) that began when the operation did. Its path and
 * hash are the art columns the row is written with; a failed pick never
 * falls back to BoardGameGeek's main image.
 */
interface PickedArt {
  artPath: string;
  artHash: string;
  deadline: AbortSignal;
}

/** The deadline a pick's art step runs within, started at the operation's top; a 503 where no store is configured. */
function artDeadline(deps: SuggestionsDeps, pick: BoxArtPick | null, name: string): AbortSignal | null {
  if (pick === null) return null;
  if (!deps.art || !deps.covers) {
    throw new ApiError(503, `${name} wasn't saved: this deployment has no file store for box art`);
  }
  return deps.art.deadline();
}

/**
 * Makes `pick`'s art for game `gameId` of BoardGameGeek entry `bggId` (see
 * PickedArt), or refuses: a 400 for a cover that isn't one of the entry's,
 * a 502 for a failure of BoardGameGeek's or the store's side or for running
 * past the deadline. Nothing is written to the store until the cover is
 * known to be the game's own.
 */
async function pickArt(
  deps: SuggestionsDeps,
  { gameId, bggId, name }: { gameId: string; bggId: number | undefined; name: string },
  pick: BoxArtPick,
  deadline: AbortSignal,
): Promise<PickedArt> {
  const art = deps.art!;
  if (bggId === undefined) throw new ApiError(400, `${name} has no BoardGameGeek entry to pick a cover from`);
  const failed = (what: string) => (err: unknown) => {
    if (!(err instanceof ArtFailure)) throw err;
    throw new ApiError(
      502,
      `${name} wasn't saved: its box art couldn't be ${what} (${err.message}). Try again in a minute.`,
      {},
      err,
    );
  };
  const covers = await coversOf(deps, bggId, deadline);
  if (covers.outcome !== 'found' && covers.outcome !== 'none') {
    throw new ApiError(502, `${name} wasn't saved: BoardGameGeek's covers couldn't be checked. Try again in a minute.`);
  }
  const cover = covers.outcome === 'found' ? covers.covers.find((c) => c.imageId === pick.imageId) : undefined;
  if (!cover) throw new ApiError(400, `that cover is not one of ${name}'s English editions on BoardGameGeek`);
  const url = await art.locate({ image: cover.image }, deadline).catch(failed('found'));
  const bytes = await art.download(url, deadline).catch(failed('fetched'));
  const webp = await art.convert(bytes, { zoom: pick.zoom, x: pick.x, y: pick.y }).catch(failed('cut'));
  const hash = contentHash(webp);
  const path = artPath(gameId, hash);
  await art.put(path, webp, deadline).catch(failed('saved'));
  return { artPath: path, artHash: hash, deadline };
}

/**
 * A game added with no cover picked gets its BoardGameGeek entry's main
 * picture, cut as a move cuts it, so every game is added with art. When
 * BoardGameGeek or the store doesn't answer, or the deadline (which began
 * with the operation, as a pick's does) passes, the add is refused with a
 * 502 to try again, as a failed pick is, and nothing is stored. Null only
 * where nothing can be fetched: no store, or a game with no entry.
 */
async function mainArt(
  deps: SuggestionsDeps,
  { gameId, bggId, name }: { gameId: string; bggId: number | undefined; name: string },
  deadline: AbortSignal | undefined,
): Promise<PickedArt | null> {
  const art = deps.art;
  if (!art || bggId === undefined || !deadline) return null;
  const failed = (what: string) => (err: unknown) => {
    if (!(err instanceof ArtFailure)) throw err;
    throw new ApiError(
      502,
      `${name} wasn't saved: its box art couldn't be ${what} (${err.message}). Try again in a minute.`,
      {},
      err,
    );
  };
  const url = await art.locate({ item: bggId }, deadline).catch(failed('found'));
  const bytes = await art.download(url, deadline).catch(failed('fetched'));
  const webp = await art.convert(bytes).catch(failed('cut'));
  const hash = contentHash(webp);
  const path = artPath(gameId, hash);
  await art.put(path, webp, deadline).catch(failed('saved'));
  return { artPath: path, artHash: hash, deadline };
}

/**
 * Deletes a pick's file when the write it was for didn't happen (a failed or
 * lost transaction), only where files are deleted at all (production, `files`)
 * and only if no game's row names the path: a double tap's other write, or a
 * game that already had this very cut, owns it. A failed delete is reported.
 */
async function dropUnusedArt(deps: SuggestionsDeps, db: LibSQLDatabase, path: string): Promise<void> {
  if (!deps.files) return;
  try {
    const [named] = await db.select({ id: games.id }).from(games).where(eq(games.artPath, path));
    if (!named) await deps.files.del([path]);
  } catch (err) {
    await reportError(
      'suggestions: deleting a box art that was not saved failed',
      new Error(`the box art ${path} is left in the store`, { cause: err }),
    );
  }
}

/**
 * Runs the write a pick's art is for: refused before it if the deadline has
 * passed, and the stored file dropped (dropUnusedArt) if it throws, as a
 * lost race does. Without a pick it is just `run`.
 */
async function writing<T>(
  deps: SuggestionsDeps,
  db: LibSQLDatabase,
  picked: PickedArt | null,
  name: string,
  run: () => Promise<T>,
): Promise<T> {
  if (picked === null) return run();
  try {
    if (picked.deadline.aborted) {
      throw new ApiError(502, `${name} wasn't saved: its box art took too long. Try again in a minute.`);
    }
    return await run();
  } catch (err) {
    await dropUnusedArt(deps, db, picked.artPath);
    throw err;
  }
}

const NAME_ERROR = 'name must be 1–30 letters, digits, spaces or basic punctuation';
const NOTE_ERROR = `note must be at most ${NOTE_MAX} characters`;

/** The trimmed display name, or null when it doesn't fit NAME_RE; anything but a string fails. */
function checkName(v: unknown): string | null {
  const name = typeof v === 'string' ? v.trim() : '';
  return NAME_RE.test(name) ? name : null;
}

/**
 * The note with its whitespace collapsed, or null when it is too long or
 * holds control characters; anything but a string reads as no note.
 */
function cleanNote(v: unknown): string | null {
  const note = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  return note.length > NOTE_MAX || /[\p{C}]/u.test(note) ? null : note;
}

const mintId = (deps: SuggestionsDeps) => (deps.randomId ?? (() => `sug-${randomBytes(6).toString('hex')}`))();

/**
 * The id a game gets when it joins the wishlist: its name as a readable slug (`spirit-island`),
 * numbered when a game or suggestion already has it. A name with no letter or digit falls back to
 * the suggestion's own id. Read-then-write like the duplicate check: the id is the primary key, so a
 * second game taking it in the same instant fails its insert rather than overwriting.
 */
async function mintGameId(db: LibSQLDatabase, game: string, fallback: string): Promise<string> {
  const slug = slugOfName(game);
  if (!slug) return fallback;
  const used = await Promise.all([
    db.select({ id: games.id }).from(games),
    db.select({ id: suggestions.id }).from(suggestions),
  ]);
  return freeSlug(slug, new Set(used.flat().map((r) => r.id)));
}

function validateGame(v: unknown): { ok: true; game: string } | { ok: false; error: string } {
  const game = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (game.length < GAME_MIN || game.length > GAME_MAX || /[\p{C}]/u.test(game)) {
    return { ok: false, error: `game must be ${GAME_MIN}–${GAME_MAX} characters` };
  }
  return { ok: true, game };
}

/**
 * A suggestion's or an add's game, name and note, cleaned, in that order of
 * checking; a 400 naming the first that fails.
 */
function entryOf(input: { game: unknown; name: unknown; note?: unknown }): {
  game: string;
  name: string;
  note: string;
} {
  const g = validateGame(input.game);
  if (!g.ok) throw new ApiError(400, g.error);
  const name = checkName(input.name);
  if (name === null) throw new ApiError(400, NAME_ERROR);
  const note = cleanNote(input.note);
  if (note === null) throw new ApiError(400, NOTE_ERROR);
  return { game: g.game, name, note };
}

/** What a decision may bring besides its id: a corrected name and previewed details (null for none). */
export interface ApprovalInput {
  game?: unknown;
  details?: unknown;
  /** The cover picked and framed for the game's box art (BoxArtPick); an approval only. */
  art?: unknown;
}

/** The owner's queue: everything still waiting on a decision, the ones whose email never went out included. */
export async function pendingList(deps: SuggestionsDeps): Promise<Suggestion[]> {
  const db = await deps.db();
  const waiting = await db
    .select()
    .from(suggestions)
    .where(inArray(suggestions.status, [...DECIDABLE]))
    .orderBy(desc(suggestions.createdAt));
  return waiting.map(view);
}

/**
 * Every game on the wishlist: the written ones first, then those added on
 * the site, newest first, as the friends' suggestions always were; each
 * with the note of the suggestion it came from.
 */
export async function wishlist(deps: Pick<SuggestionsDeps, 'db'>): Promise<WishlistGame[]> {
  const db = await deps.db();
  const wanted = await db.select().from(games).where(eq(games.status, 'wanted'));
  const notes = await db
    .select({ gameId: suggestions.gameId, note: suggestions.note })
    .from(suggestions)
    .where(eq(suggestions.status, 'approved'));
  const noteOf = new Map(notes.map((n) => [n.gameId, n.note]));
  return wanted
    .sort((a, b) => (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity) || a.name.localeCompare(b.name))
    .map((g) => ({ ...g, note: noteOf.get(g.id) ?? '' }));
}

/** The suggestion behind an emailed link, for the owner (the resolver checks): a bad id is a 400, a missing one a 404. */
export async function openEmailed(deps: SuggestionsDeps, id: unknown): Promise<Suggestion> {
  if (typeof id !== 'string' || !SLUG_RE.test(id) || !isSuggestionId(id)) {
    throw new ApiError(400, 'This link is incomplete or mistyped. Open it again from the email.');
  }
  return view(await loadSuggestion(await deps.db(), id, 'There is no suggestion behind this link any more.'));
}

/**
 * What the approve and deny pages show before the owner decides: the lookup
 * for the friend's name, or for `game` when the owner corrects it. Still a
 * read that changes nothing, the correction included; null once the
 * suggestion is decided, or with no lookup configured.
 */
export async function previewEmailed(
  deps: SuggestionsDeps,
  item: Suggestion,
  game: unknown,
): Promise<LookupResult | null> {
  if (!decidable(item.status)) return null;
  let name = item.game;
  if (game !== undefined && game !== null) {
    const g = validateGame(game);
    if (!g.ok) throw new ApiError(400, `Nothing was looked up: the ${g.error}.`, { code: 'BAD_NAME' });
    name = g.game;
  }
  return lookUp(deps, name);
}

/** A decided suggestion as it now stands, and how its lookup went when one ran. */
export interface Decided {
  item: Suggestion | null;
  lookup?: LookupOutcome;
}

/**
 * Approves or denies a waiting suggestion, as the owner (the resolver has
 * checked the session). One already decided, or decided meanwhile from the
 * other place, is a 409 naming its status (`extensions.status`). An
 * approval may rename the game (refused with a 409 onto one already listed)
 * and bring the details the owner saw; without them it's looked up here.
 */
export async function decideSuggestion(
  deps: SuggestionsDeps,
  input: ApprovalInput & { id: unknown; decision: 'approve' | 'deny' },
): Promise<Decided> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const pick = input.decision === 'approve' ? pickOf(input.art) : null;
  if (input.decision !== 'approve' && input.art != null) throw new ApiError(400, 'a denial has no box art');
  const deadline = artDeadline(deps, pick, 'the game');
  const mainDeadline = pick ? undefined : deps.art?.deadline();
  const item = await loadSuggestion(db, input.id);
  const already = (status: string) =>
    new ApiError(409, `${item.gameName} was already ${status}`, { code: 'ALREADY_DECIDED', status });
  if (!decidable(item.status)) throw already(item.status);

  let game = item.gameName;
  let saved: Awaited<ReturnType<typeof detailsFor>> | null = null;
  if (input.decision === 'approve') {
    if (input.game !== undefined) {
      const g = validateGame(input.game);
      if (!g.ok) throw new ApiError(400, g.error);
      game = g.game;
    }
    const dup = await listedAs(db, game, item.id);
    if (dup) throw alreadyListed(dup, 'list');
    const given =
      input.details === undefined ? undefined : input.details === null ? null : ok(previewedDetails(input.details));
    saved = await detailsFor(deps, game, given);
  }
  // The game gets a readable id from its name, and its art file is named for it.
  const gameId = saved ? await mintGameId(db, game, item.id) : item.id;
  const picked = !saved
    ? null
    : pick && deadline
      ? await pickArt(deps, { gameId, bggId: saved.details?.bggId, name: game }, pick, deadline)
      : await mainArt(deps, { gameId, bggId: saved.details?.bggId, name: game }, mainDeadline);

  const at = now();
  const status = input.decision === 'approve' ? 'approved' : 'denied';
  const decideInTransaction = () =>
    db.transaction(async (tx) => {
      const [updated] = await tx
        .update(suggestions)
        .set({ status, decidedAt: at })
        .where(and(eq(suggestions.id, item.id), inArray(suggestions.status, [...DECIDABLE])))
        .returning();
      if (!updated) return null;
      if (!saved) return updated;
      // The suggestion keeps its own id (the emailed links name it); the game has its own.
      await tx
        .insert(games)
        .values(
          gameFrom(gameId, game, item.source, item.source === 'friend' ? item.name : null, saved.details, at, picked),
        );
      const info = saveInfo(tx, game, saved, at);
      if (info) await info;
      const [linked] = await tx.update(suggestions).set({ gameId }).where(eq(suggestions.id, item.id)).returning();
      return linked;
    });
  const decided = await writing(deps, db, picked, game, async () => {
    const result = await decideInTransaction();
    if (!result) {
      const [current] = await db
        .select({ status: suggestions.status })
        .from(suggestions)
        .where(eq(suggestions.id, item.id));
      throw already(current && !decidable(current.status) ? current.status : 'decided');
    }
    return result;
  });
  return { item: view(decided), ...(saved?.lookup ? { lookup: saved.lookup } : {}) };
}

/** Looks a game up without storing anything, for the add form and the queue to show. */
export async function previewGame(deps: SuggestionsDeps, game: unknown): Promise<LookupResult> {
  const g = validateGame(game);
  if (!g.ok) throw new ApiError(400, g.error);
  // The owner picks from what a preview offers, so it may offer games with a similar name.
  const result = await lookUp(deps, g.game, true);
  return result ?? { outcome: 'unavailable' };
}

/**
 * Looks a game up by the BGG id or game link the owner pasted, without
 * storing anything, for the edit form to show as a card before it saves. A
 * value that is neither is a 400.
 */
export async function previewBggId(deps: SuggestionsDeps, raw: unknown): Promise<LookupResult> {
  const ref = parseBggRef(raw);
  if (ref === null) throw new ApiError(400, BGG_ID_ERROR);
  if (ref.family) {
    const { lookupFamily } = deps;
    if (!lookupFamily) return { outcome: 'unavailable' };
    return reported(await attempt(() => lookupFamily(ref.id)));
  }
  return (await lookUpId(deps, ref.id, ref.rpg)) ?? { outcome: 'unavailable' };
}

const BGG_ID_ERROR = 'paste a BoardGameGeek game link (boardgamegeek.com/boardgame/… or /rpg/…) or its id';

export interface AddInput {
  game: unknown;
  name: unknown;
  note?: unknown;
  details?: unknown;
  /** The cover picked and framed for the game's box art (BoxArtPick). */
  art?: unknown;
}

/**
 * The owner adding a game straight to the wishlist: stored approved, no
 * email. Details previewed on the form come with it (null when the owner
 * adds it without any); without them it is looked up as an approval is.
 */
export async function addGame(deps: SuggestionsDeps, input: AddInput): Promise<Decided> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const { game, name, note } = entryOf(input);
  const pick = pickOf(input.art);
  const deadline = artDeadline(deps, pick, game);
  const mainDeadline = pick ? undefined : deps.art?.deadline();
  const given =
    input.details === undefined ? undefined : input.details === null ? null : ok(previewedDetails(input.details));
  const dup = await listedAs(db, game);
  if (dup) throw alreadyListed(dup, 'list');
  const saved = await detailsFor(deps, game, given);

  const suggestionId = mintId(deps);
  const id = await mintGameId(db, game, suggestionId);
  const at = now();
  // Checked before any art is stored: nothing after the store's write may refuse without dropping it.
  const suggestion = row(
    suggestionRow,
    {
      id: suggestionId,
      gameName: game,
      name,
      note,
      status: 'approved',
      source: 'owner',
      gameId: id,
      createdAt: at,
      decidedAt: at,
    },
    `${game}'s suggestion`,
  );
  const picked =
    pick && deadline
      ? await pickArt(deps, { gameId: id, bggId: saved.details?.bggId, name: game }, pick, deadline)
      : await mainArt(deps, { gameId: id, bggId: saved.details?.bggId, name: game }, mainDeadline);
  await writing(deps, db, picked, game, () =>
    db.transaction(async (tx) => {
      await tx.insert(games).values(gameFrom(id, game, 'owner', null, saved.details, at, picked));
      await tx.insert(suggestions).values(suggestion);
      const info = saveInfo(tx, game, saved, at);
      if (info) await info;
    }),
  );
  const [stored] = await db.select().from(suggestions).where(eq(suggestions.id, suggestionId));
  return { item: view(stored), ...(saved.lookup ? { lookup: saved.lookup } : {}) };
}

export interface SuggestInput {
  game: unknown;
  name: unknown;
  note?: unknown;
}

/** BGG's spelling of `game` when it's only a matter of case, spacing or punctuation; otherwise `game`. */
async function spelt(deps: SuggestionsDeps, game: string): Promise<string> {
  if (!deps.spelling) return game;
  const bgg = await deps.spelling(game);
  return bgg && normalize(bgg) === normalize(game) && validateGame(bgg).ok ? bgg : game;
}

/** A new suggestion from the form, stored and then emailed to the owner. */
export async function suggestGame(deps: SuggestionsDeps, input: SuggestInput): Promise<Suggestion> {
  const { mailer } = deps;
  const now = deps.now ?? (() => Date.now());
  if (!mailer) throw new ApiError(503, 'Suggestions are not open yet');
  const { game: typed, name, note } = entryOf(input);
  const db = await deps.db();

  // Read-then-write: two different people suggesting the same game in the
  // same instant can both get through. Accepted; the owner just sees two
  // emails and approves one. A lock isn't worth it at this traffic.
  const dup = await listedAs(db, typed);
  if (dup) throw alreadyListed(dup, 'wishlist');
  const waiting = await db
    .select()
    .from(suggestions)
    .where(inArray(suggestions.status, [...DECIDABLE]));
  const sameGame = waiting.filter((s) => normalize(s.gameName) === normalize(typed));
  const pending = sameGame.find((s) => s.status === 'pending');
  if (pending) {
    throw new ApiError(409, `${pending.gameName} has already been suggested and is waiting for approval`);
  }
  // Only the same person's unsent suggestion is theirs to send again; one
  // someone else made whose email failed stays theirs, beside this one.
  const queued = sameGame.find((s) => s.status === 'unsent' && s.name.toLowerCase() === name.toLowerCase());

  const game = await spelt(deps, typed);
  const createdAt = now();
  const fresh = (id: string) =>
    row(
      suggestionRow,
      { id, gameName: game, name, note, status: 'pending', source: 'friend', createdAt },
      `${game}'s suggestion`,
    );

  // Store first, then email, so the links in the owner's inbox always
  // resolve. If delivery fails, mark it unsent so the suggester can retry
  // instead of hitting the duplicate check for a request the owner never
  // received; it stays in the owner's queue all the same. The same
  // person's one whose email never went out is the same suggestion, sent
  // again: it keeps its id, so the owner's queue holds it once. Taking it back and storing it again is
  // one transaction, so a decision can't land between them; one the owner
  // decided before it (the delete finds no unsent row) stands, and this is
  // a new suggestion under a new id.
  const id = await db.transaction(async (tx) => {
    const taken = queued
      ? await tx
          .delete(suggestions)
          .where(and(eq(suggestions.id, queued.id), eq(suggestions.status, 'unsent')))
          .returning({ id: suggestions.id })
      : [];
    const kept = taken[0]?.id ?? mintId(deps);
    await tx.insert(suggestions).values(fresh(kept));
    return kept;
  });
  const item: Suggestion = { id, game, name, note, status: 'pending', createdAt, source: 'friend' };
  const link = (page: string) => `${deps.baseUrl()}/${page}?id=${encodeURIComponent(id)}`;

  try {
    await mailer.send(approvalMail(item, link('approve'), link('deny')));
  } catch (err) {
    // The owner can decide it from the site's queue while the send is
    // still trying; a decision stands, so only a pending record becomes
    // unsent.
    await db
      .update(suggestions)
      .set({ status: 'unsent' })
      .where(and(eq(suggestions.id, id), eq(suggestions.status, 'pending')));
    throw err;
  }
  return item;
}

export interface EditInput {
  id: unknown;
  game?: unknown;
  /** The note of the suggestion the game came from; a written entry has none. */
  note?: unknown;
  details?: unknown;
  /** The date a game on Coming Soon is due, as the date picker sends it; blank clears it. */
  arriving?: unknown;
  /** The owner's own awards for the game's BGG id, replacing the ones stored (api/_resolvers/awards.ts). */
  awards?: unknown;
}

/** The game an edit answers. */
export interface Edited {
  id: string;
  name: string;
}

/** The statuses the owner can edit a game in: all but a removed one (#456). */
const EDITABLE = ['wanted', 'arriving', 'owned'] as const;

/**
 * The BGG entry an edit moves a game to, or null when it is the one the
 * game already has (BGG isn't asked then). An id that isn't a BGG game link
 * or number is a 400, one BGG doesn't have a 404, and BGG not answering a
 * 502, with nothing saved in any case.
 */
async function moveTo(deps: SuggestionsDeps, game: GameRowType, raw: unknown) {
  const ref = parseBggRef(raw);
  if (ref === null) throw new ApiError(400, BGG_ID_ERROR);
  const { id, rpg } = ref;
  if (ref.family)
    throw new ApiError(
      400,
      'that is a line of games: paste the link of one of its items (boardgamegeek.com/rpgitem/…)',
    );
  if (!rpg && id === game.bggId) return null;
  const result = await lookUpId(deps, id, rpg);
  if (result?.outcome !== 'found') {
    if (result?.outcome === 'no-match') throw new ApiError(404, `BoardGameGeek has no game with id ${id}`);
    throw new ApiError(502, `BoardGameGeek didn't answer for ${id}: try again in a minute`);
  }
  const d = result.details;
  const item = d.honours ? { ...(d.summary ? { summary: d.summary } : {}), honours: d.honours } : null;
  return {
    details: fromLookup(d),
    // A role-playing item keeps its id apart from the board games', only to show it as matched.
    rpgId: rpg ? id : null,
    name: d.name || game.name,
    saved: { details: fromLookup(d), weight: d.weight, bggName: d.name || undefined, item },
  };
}

/**
 * The owner editing how a game reads, whether it is on the wishlist, on
 * Coming Soon or in the collection (#456), and the note it came with. Players
 * and playing time are kept in step with their labels ("2–4", "30–45 min"),
 * and the heading a game files under follows from them and its keywords
 * (api/_lib/section.ts) whenever one of those changes: the owner picks none.
 */
export async function editGame(deps: SuggestionsDeps, input: EditInput): Promise<Edited> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const pick = pickOf(
    input.details && typeof input.details === 'object' ? (input.details as { art?: unknown }).art : undefined,
  );
  const game = await loadGame(db, input.id, EDITABLE);
  const deadline = artDeadline(deps, pick, game.name);
  const fields: Partial<typeof games.$inferInsert> = {};
  if (input.game !== undefined) {
    const g = validateGame(input.game);
    if (!g.ok) throw new ApiError(400, g.error);
    const dup = await listedAs(db, g.game, game.id);
    if (dup) throw alreadyListed(dup, 'list');
    fields.name = g.game;
  }
  let moved: Awaited<ReturnType<typeof moveTo>> | null = null;
  if (input.details !== undefined) {
    const base: Details = {
      min: game.minPlayers,
      max: game.maxPlayers,
      mins: game.minutes,
      from: minutesFrom(game.dur, game.minutes),
      desc: game.description,
      kw: game.keywords,
      ...(isSection(game.section) ? { section: game.section } : {}),
    };
    const d = ok(mergeDetails(base, input.details));
    const bgg = (input.details as { bgg?: unknown }).bgg;
    // A pasted or picked BGG entry other than the stored one replaces what
    // BGG supplies; what the owner changed in this same save stays theirs.
    moved = bgg === undefined || bgg === null ? null : await moveTo(deps, game, bgg);
    const kept = (differs: boolean, mine: Details, theirs: Details | undefined) =>
      moved && theirs && !differs ? theirs : mine;
    const players = kept(d.min !== game.minPlayers || d.max !== game.maxPlayers, d, moved?.details);
    const time = kept(d.mins !== game.minutes || d.from !== base.from, d, moved?.details);
    const text = kept(d.desc !== tidy(game.description), d, moved?.details);
    Object.assign(fields, {
      minPlayers: players.min,
      maxPlayers: players.max,
      minutes: time.mins,
      description: text.desc,
      keywords: d.kw,
      section: d.section ?? null,
    });
    if (moved) {
      Object.assign(fields, {
        bggId: moved.details.bggId ?? null,
        rpgId: moved.rpgId,
        year: moved.details.year ?? null,
        image: moved.details.img ?? null,
      });
    }
    if (players.min !== game.minPlayers || players.max !== game.maxPlayers) {
      fields.players = playersLabel(players.min, players.max);
    }
    const rawShort = (input.details as { short?: unknown }).short;
    if (rawShort !== undefined) {
      const line = typeof rawShort === 'string' ? tidy(rawShort) : null;
      if (line === null || line.length > SHORT_MAX || /[\p{C}]/u.test(line))
        throw new ApiError(400, `the short description must be at most ${SHORT_MAX} characters`);
      // Saved as written: BoardGameGeek's summary no longer stands in for it.
      // A game on Coming Soon or the shelf keeps a line: its card can't be blank.
      const blank = line === '' && game.status !== 'wanted';
      if (!blank && line !== (game.short ?? ''))
        Object.assign(fields, { short: line === '' ? null : line, bggSummary: false });
    }
    if (time.mins !== game.minutes || time.from !== base.from) fields.dur = durLabel(time.from, time.mins);
    // The heading follows the facts the owner sees, unless she names one (a wishlist edit's `type`).
    const facts = { max: players.max, mins: time.mins, kw: d.kw };
    const changed =
      players.max !== game.maxPlayers ||
      time.mins !== game.minutes ||
      [...d.kw].sort().join() !== [...game.keywords].sort().join();
    if (game.status === 'wanted') {
      const named = (input.details as { type?: unknown }).type !== undefined;
      if (!named && changed) fields.section = inferSectionFromEdit(facts);
    } else if (changed) {
      fields.collectionGroup = inferGroup(facts);
    }
  }
  if (input.arriving !== undefined) {
    if (game.status !== 'arriving') throw new ApiError(400, `${game.name} isn't on its way, so it has no arrival date`);
    fields.arriving = parseArrives(input.arriving);
  }
  // The owner's awards are the BGG id's, so two games sharing an id share them; a BGG match changed in this
  // same save takes them to the new id (the old id's rows stay).
  // A role-playing game moved to keeps no id, so the old board game's isn't the one in use.
  const bggIdNow = moved ? (moved.details.bggId ?? null) : game.bggId;
  let awards: { bggId: number; list: OwnAward[] } | undefined;
  if (input.awards !== undefined) {
    if (bggIdNow === null) throw new ApiError(400, `${game.name} has no BoardGameGeek match yet: match it first`);
    const listed = moved?.saved.item?.honours ?? (await bggHonours(db, bggIdNow));
    awards = { bggId: bggIdNow, list: checkedAwards(input.awards, listed, new Date(now()).getUTCFullYear()) };
  }
  let note: string | undefined;
  if (input.note !== undefined) {
    // Unlike a new suggestion's, an edit's note must be text: null is a
    // bad request, not a cleared note ("" clears it).
    const cleaned = typeof input.note === 'string' ? cleanNote(input.note) : null;
    if (cleaned === null) throw new ApiError(400, NOTE_ERROR);
    const [from] = await db.select({ id: suggestions.id }).from(suggestions).where(eq(suggestions.gameId, game.id));
    if (!from) throw new ApiError(400, 'only a game suggested on the site has a note');
    note = cleaned;
  }
  // The art changes only when a cover is picked and saved: a changed BGG number alone leaves it.
  const picked =
    pick && deadline
      ? await pickArt(
          deps,
          { gameId: game.id, bggId: bggIdNow ?? undefined, name: fields.name ?? game.name },
          pick,
          deadline,
        )
      : null;
  // The old picture's edge colour no longer fits: Index files reads the new one.
  if (picked) Object.assign(fields, { artPath: picked.artPath, artHash: picked.artHash, artEdge: null });
  if (Object.keys(fields).length === 0 && note === undefined && awards === undefined)
    throw new ApiError(400, 'nothing to change');
  await writing(deps, db, picked, game.name, async () => {
    // An imported game's `image` is the collection's own file, which the wishlist's rule refuses: not checked unless it changed.
    const image = game.status !== 'wanted' && fields.image === undefined ? { image: null } : {};
    row(gameRow, { ...game, ...fields, ...image }, `${game.name}'s row`);
    await db.transaction(async (tx) => {
      if (Object.keys(fields).length > 0) {
        const updated = await tx.update(games).set(fields).where(eq(games.id, game.id)).returning({ id: games.id });
        // A game removed since it was read has no row to name the new art.
        if (picked && updated.length === 0) throw new ApiError(409, `${game.name} was removed meanwhile`);
      }
      if (moved) {
        const info = saveInfo(tx, moved.name, moved.saved, now());
        if (info) await info;
      }
      if (note !== undefined) await tx.update(suggestions).set({ note }).where(eq(suggestions.gameId, game.id));
      if (awards) for (const statement of awardStatements(tx, awards.bggId, awards.list)) await statement;
    });
  });
  // The art it replaced is no one's now (production only, as Remove deletes files).
  if (picked && game.artPath && game.artPath !== picked.artPath) await dropUnusedArt(deps, db, game.artPath);
  return { id: game.id, name: fields.name ?? game.name };
}
