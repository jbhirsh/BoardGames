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
import { type OwnAward, bggHonours, checkedAwards, awardStatements } from './awards.js';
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

/**
 * The owner edits a game anywhere (#456). Labels stay in step with numbers, and the heading
 * follows players, time and keywords (section.ts).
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
    // A new BGG entry replaces BGG's data, except what this save changed.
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
        // Unset where the new entry has no picture, which leaves the old one unwritten. An imported
        // game's is the site's own file, which the row's rule refuses.
        image: moved.details.img,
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
  // Awards belong to the BGG id (shared); a new match takes them to the new id. An RPG keeps no id,
  // so the old board game's isn't used.
  const bggIdNow = moved ? (moved.details.bggId ?? null) : game.bggId;
  let awards: { bggId: number; list: OwnAward[] } | undefined;
  if (input.awards !== undefined) {
    if (bggIdNow === null) throw new ApiError(400, `${game.name} has no BoardGameGeek match yet: match it first`);
    const listed = moved?.saved.item?.honours ?? (await bggHonours(db, bggIdNow));
    awards = { bggId: bggIdNow, list: checkedAwards(input.awards, listed, new Date(now()).getUTCFullYear()) };
  }
  let note: string | undefined;
  if (input.note !== undefined) {
    // An edit's note must be text: null is a bad request, "" clears.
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
