// The owner's edit of a game, and its move on from the wishlist (#456).

import type { SuggestionsDeps } from './deps.js';
import {
  type GameRowType,
  fromLookup,
  loadGame,
  listedAs,
  alreadyListed,
  type Details,
  minutesFrom,
  isSection,
  ok,
  mergeDetails,
  tidy,
  playersLabel,
  durLabel,
  saveInfo,
  validateGame,
  cleanNote,
  NOTE_ERROR,
} from './gameDetails.js';
import { parseBggRef } from '../_lib/bggId.js';
import { ApiError } from './errors.js';
import { BGG_ID_ERROR, lookUpId } from './lookups.js';
import { pickOf, artDeadline, pickArt, writing, dropUnusedArt } from './artPick.js';
import { games, suggestions } from '../_db/schema.js';
import { SHORT_MAX } from '../_lib/limits.js';
import { inferSectionFromEdit, inferGroup } from '../_lib/section.js';
import { parseArrives } from '../_lib/arrives.js';
import { bggHonours, checkedAwards, awardStatements } from './awards.js';
import type { KnownAward } from '../_lib/awardSearch.js';
import { eq } from 'drizzle-orm';
import { checked as row, gameRow } from '../_db/validation.js';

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
 * The BGG entry an edit moves to, or null if unchanged. Bad id 400, unknown 404, BGG silent 502;
 * nothing saved.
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

type Fields = Partial<typeof games.$inferInsert>;
type Moved = Awaited<ReturnType<typeof moveTo>> | null;
type Db = Awaited<ReturnType<SuggestionsDeps['db']>>;

/** A new name, refused if it isn't one or another game is listed under it. */
async function nameFields(db: Db, game: GameRowType, raw: unknown): Promise<Fields> {
  if (raw === undefined) return {};
  const g = validateGame(raw);
  if (!g.ok) throw new ApiError(400, g.error);
  const dup = await listedAs(db, g.game, game.id);
  if (dup) throw alreadyListed(dup, 'list');
  return { name: g.game };
}

const storedDetails = (game: GameRowType): Details => ({
  min: game.minPlayers,
  max: game.maxPlayers,
  mins: game.minutes,
  from: minutesFrom(game.dur, game.minutes),
  desc: game.description,
  kw: game.keywords,
  ...(isSection(game.section) ? { section: game.section } : {}),
});

/** What a new BGG entry fills in beyond the players, time and text. */
function entryFields(moved: Moved): Fields {
  if (!moved) return {};
  return {
    bggId: moved.details.bggId ?? null,
    rpgId: moved.rpgId,
    year: moved.details.year ?? null,
    // Unset where the new entry has no picture, which leaves the old one unwritten. An imported
    // game's is the site's own file, which the row's rule refuses.
    image: moved.details.img,
  };
}

/** The short line the owner wrote, saved as written: BoardGameGeek's summary no longer stands in. */
function shortFields(game: GameRowType, raw: unknown): Fields {
  if (raw === undefined) return {};
  const line = typeof raw === 'string' ? tidy(raw) : null;
  if (line === null || line.length > SHORT_MAX || /[\p{C}]/u.test(line))
    throw new ApiError(400, `the short description must be at most ${SHORT_MAX} characters`);
  // A game on Coming Soon or the shelf keeps a line: its card can't be blank.
  if (line === '' && game.status !== 'wanted') return {};
  if (line === (game.short ?? '')) return {};
  return { short: line === '' ? null : line, bggSummary: false };
}

/**
 * The heading follows the facts the owner sees, unless she names one (a wishlist edit's `type`).
 */
function headingFields(game: GameRowType, facts: { max: number; mins: number; kw: string[] }, named: boolean): Fields {
  const changed =
    facts.max !== game.maxPlayers ||
    facts.mins !== game.minutes ||
    [...facts.kw].sort().join() !== [...game.keywords].sort().join();
  if (!changed) return {};
  if (game.status !== 'wanted') return { collectionGroup: inferGroup(facts) };
  return named ? {} : { section: inferSectionFromEdit(facts) };
}

/** The columns an edit of the game's details sets, and the BGG entry it moves to. */
async function detailFields(deps: SuggestionsDeps, game: GameRowType, input: unknown) {
  const base = storedDetails(game);
  const d = ok(mergeDetails(base, input));
  const { bgg, short, type } = input as { bgg?: unknown; short?: unknown; type?: unknown };
  // A new BGG entry replaces BGG's data, except what this save changed.
  const moved: Moved = bgg === undefined || bgg === null ? null : await moveTo(deps, game, bgg);
  const kept = (differs: boolean): Details => (moved && !differs ? moved.details : d);
  const players = kept(d.min !== game.minPlayers || d.max !== game.maxPlayers);
  const time = kept(d.mins !== game.minutes || d.from !== base.from);
  const text = kept(d.desc !== tidy(game.description));
  const relabel: Fields = {};
  if (players.min !== game.minPlayers || players.max !== game.maxPlayers)
    relabel.players = playersLabel(players.min, players.max);
  if (time.mins !== game.minutes || time.from !== base.from) relabel.dur = durLabel(time.from, time.mins);
  const fields: Fields = {
    minPlayers: players.min,
    maxPlayers: players.max,
    minutes: time.mins,
    description: text.desc,
    keywords: d.kw,
    section: d.section ?? null,
    ...entryFields(moved),
    ...relabel,
    ...shortFields(game, short),
    ...headingFields(game, { max: players.max, mins: time.mins, kw: d.kw }, type !== undefined),
  };
  return { fields, moved };
}

function arrivingFields(game: GameRowType, raw: unknown): Fields {
  if (raw === undefined) return {};
  if (game.status !== 'arriving') throw new ApiError(400, `${game.name} isn't on its way, so it has no arrival date`);
  return { arriving: parseArrives(raw) };
}

/** The game's BGG entry as this edit leaves it, and the awards BGG lists for a new one. */
interface Match {
  name: string;
  bggId: number | null;
  listed: readonly KnownAward[] | undefined;
}

/** The awards to store against the BGG id, or undefined when the edit has none. */
async function ownAwards(db: Db, match: Match, raw: unknown, year: number) {
  if (raw === undefined) return undefined;
  const { name, bggId } = match;
  if (bggId === null) throw new ApiError(400, `${name} has no BoardGameGeek match yet: match it first`);
  const listed = match.listed ?? (await bggHonours(db, bggId));
  return { bggId, list: checkedAwards(raw, listed, year) };
}

/** An edit's note must be text: null is a bad request, "" clears. */
async function noteFor(db: Db, game: GameRowType, raw: unknown): Promise<string | undefined> {
  if (raw === undefined) return undefined;
  const cleaned = typeof raw === 'string' ? cleanNote(raw) : null;
  if (cleaned === null) throw new ApiError(400, NOTE_ERROR);
  const [from] = await db.select({ id: suggestions.id }).from(suggestions).where(eq(suggestions.gameId, game.id));
  if (!from) throw new ApiError(400, 'only a game suggested on the site has a note');
  return cleaned;
}

/** What one edit writes, in one transaction. */
interface Change {
  game: GameRowType;
  fields: Fields;
  moved: Moved;
  note: string | undefined;
  awards: Awaited<ReturnType<typeof ownAwards>>;
  picked: Awaited<ReturnType<typeof pickArt>> | null;
}

async function store(db: Db, { game, fields, moved, note, awards, picked }: Change, now: number) {
  // An imported game's `image` is the collection's own file, which the wishlist's rule refuses: not checked unless it changed.
  const image = game.status !== 'wanted' && fields.image === undefined ? { image: null } : {};
  row(gameRow, { ...game, ...fields, ...image }, `${game.name}'s row`);
  await db.transaction(async (tx) => {
    if (Object.keys(fields).length > 0) {
      const updated = await tx.update(games).set(fields).where(eq(games.id, game.id)).returning({ id: games.id });
      // A game removed since it was read has no row to name the new art.
      if (picked && updated.length === 0) throw new ApiError(409, `${game.name} was removed meanwhile`);
    }
    if (moved) await saveInfo(tx, moved.name, moved.saved, now);
    if (note !== undefined) await tx.update(suggestions).set({ note }).where(eq(suggestions.gameId, game.id));
    if (awards) for (const statement of awardStatements(tx, awards.bggId, awards.list)) await statement;
  });
}

const artOf = (details: unknown): unknown =>
  details && typeof details === 'object' ? (details as { art?: unknown }).art : undefined;

/**
 * The owner edits a game anywhere (#456). Labels stay in step with numbers, and the heading
 * follows players, time and keywords (section.ts).
 */
export async function editGame(deps: SuggestionsDeps, input: EditInput): Promise<Edited> {
  const db = await deps.db();
  const now = deps.now ?? (() => Date.now());
  const pick = pickOf(artOf(input.details));
  const game = await loadGame(db, input.id, EDITABLE);
  const deadline = artDeadline(deps, pick, game.name);
  const named = await nameFields(db, game, input.game);
  const details =
    input.details === undefined ? { fields: {}, moved: null } : await detailFields(deps, game, input.details);
  const { moved } = details;
  const fields: Fields = { ...named, ...details.fields, ...arrivingFields(game, input.arriving) };
  // Awards belong to the BGG id (shared); a new match takes them to the new id. An RPG keeps no id,
  // so the old board game's isn't used.
  const bggIdNow = moved ? (moved.details.bggId ?? null) : game.bggId;
  const match = { name: game.name, bggId: bggIdNow, listed: moved?.saved.item?.honours };
  const awards = await ownAwards(db, match, input.awards, new Date(now()).getUTCFullYear());
  const note = await noteFor(db, game, input.note);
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
  await writing(deps, db, picked, game.name, () => store(db, { game, fields, moved, note, awards, picked }, now()));
  // The art it replaced is no one's now (production only, as Remove deletes files).
  if (picked && game.artPath && game.artPath !== picked.artPath) await dropUnusedArt(deps, db, game.artPath);
  return { id: game.id, name: fields.name ?? game.name };
}
