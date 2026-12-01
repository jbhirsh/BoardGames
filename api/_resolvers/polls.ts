// Game night polls (#291): Query.poll and searchPollGames, Mutation.createPoll,
// setBallot and addPollGame. The owner makes a poll of games from the shelf
// (JSON, requireAdmin); anyone with its link, whose id is 16 random hex
// characters, ticks games under a first name, one ballot per browser's
// anonymous id (the id the wishlist votes use, so a first name is tied to it
// in the database), and may add a game of their own found on BoardGameGeek.
//
// The rules, each decided by the owner:
//   - A poll is refused on read once its 7 days are up (`closes_at`, checked
//     with every read and write). Nothing deletes its rows: there is no
//     sweep, so friends' first names and browser ids stay, unreachable.
//   - The owner can remove nothing (no ballot, no added game).
//   - No cap on ballots or added games, and no rate limit of any kind, the
//     search's included. The one named cost: a loop over the search can get
//     BoardGameGeek's shared token refused, which would stop the owner's own
//     lookups too.
//   - A poll holds its shelf games as a JSON list of slugs with no foreign
//     key, and a friend's added games live in `poll_games`, keyed by no
//     `games` id: Remove (removal.ts) has nothing to delete here. A game
//     removed afterwards is dropped by the page, and a slug reused by a new
//     game within the 7 days shows that game with the old picks: accepted.
//   - A voter's id is never answered: `ballots` are everyone's but the
//     caller's, as name and picks, and `mine` is the caller's.
//   - Every write is one statement guarded by the poll still being open, so a
//     poll closing mid-request refuses the write instead of taking it.

import { randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { ANON_RE, optionalAnonId } from '../_lib/ids.js';
import { NAME_RE } from '../_lib/limits.js';
import {
  POLL_GAMES_MAX,
  POLL_ID_RE,
  POLL_KEY_RE,
  bggKey,
  cleanTitle,
  playersText,
  timeText,
  POLL_DAYS,
} from '../_lib/polls.js';
import { SLUG_RE } from '../_lib/slug.js';
import type { LookupResult, PollSearchResult } from '../_lib/bgg.js';
import { games, pollBallots, pollGames, polls } from '../_db/schema.js';
import { ApiError } from './errors.js';

export interface PollsDeps {
  db: () => Promise<LibSQLDatabase>;
  /** A friend's search for a game, or null where BoardGameGeek isn't configured, which refuses it. */
  search?: ((query: string) => Promise<PollSearchResult>) | null;
  /** One game's details by BGG id, for adding it; null refuses an add. */
  lookupById?: ((bggId: number) => Promise<LookupResult>) | null;
  now?: () => number;
  /** 16 hex characters; a test fixes it. */
  randomId?: () => string;
}

interface Honour {
  name: string;
  year: number | null;
  result: string;
}

interface PollGameView {
  key: string;
  name: string;
  players: string;
  dur: string;
  img: string | null;
  awards: Honour[];
  addedBy: string;
}

interface BallotView {
  name: string;
  picks: string[];
}

export interface PollView {
  id: string;
  title: string;
  games: string[];
  addedGames: PollGameView[];
  closesAt: number;
  ballots: BallotView[];
  mine: BallotView | null;
}

const CLOSED = 'This poll has closed, or the link is wrong';
const DAY_MS = 24 * 60 * 60 * 1000;

const nowOf = (deps: PollsDeps) => (deps.now ?? Date.now)();

/** A poll with its added games and ballots, as `voterId` sees it: NOT_FOUND for a malformed, missing or closed id, one message for all three. */
export async function readPoll(deps: PollsDeps, rawId: unknown, rawVoterId: unknown): Promise<PollView> {
  if (typeof rawId !== 'string' || !POLL_ID_RE.test(rawId)) throw new ApiError(404, CLOSED);
  const db = await deps.db();
  const [poll] = await db
    .select()
    .from(polls)
    .where(and(eq(polls.id, rawId), gt(polls.closesAt, nowOf(deps))));
  if (!poll) throw new ApiError(404, CLOSED);
  const voterId = optionalAnonId(rawVoterId);
  const [ballots, added] = await Promise.all([
    db.select().from(pollBallots).where(eq(pollBallots.pollId, poll.id)),
    db.select().from(pollGames).where(eq(pollGames.pollId, poll.id)),
  ]);
  const view = (b: (typeof ballots)[number]): BallotView => ({ name: b.name, picks: b.picks });
  const mine = voterId === null ? undefined : ballots.find((b) => b.anonId === voterId);
  return {
    id: poll.id,
    title: poll.title,
    games: poll.games,
    addedGames: added.map((g) => ({
      key: g.key,
      name: g.name,
      players: g.players,
      dur: g.dur,
      img: g.img,
      awards: g.awards,
      addedBy: g.addedBy,
    })),
    closesAt: poll.closesAt,
    ballots: ballots
      .filter((b) => b !== mine)
      .map(view)
      .sort((a, b) => a.name.localeCompare(b.name)),
    mine: mine ? view(mine) : null,
  };
}

export interface CreatePollInput {
  title: unknown;
  games: unknown;
}

/** The owner's new poll: 1 to 40 distinct shelf games, in the order given, closing in 7 days. */
export async function createPoll(deps: PollsDeps, input: CreatePollInput): Promise<PollView> {
  const { title, games: raw } = input;
  if (typeof title !== 'string') throw new ApiError(400, 'A poll needs a title');
  if (!Array.isArray(raw) || raw.some((g: unknown) => typeof g !== 'string' || !SLUG_RE.test(g))) {
    throw new ApiError(400, 'A poll is made of games from the shelf');
  }
  const slugs = [...new Set(raw as string[])];
  if (slugs.length < 1 || slugs.length > POLL_GAMES_MAX) {
    throw new ApiError(400, `A poll has 1 to ${POLL_GAMES_MAX} games`);
  }
  const db = await deps.db();
  const owned = await db
    .select({ id: games.id })
    .from(games)
    .where(and(inArray(games.id, slugs), eq(games.status, 'owned')));
  if (owned.length !== slugs.length) throw new ApiError(400, 'Some of those games are no longer on the shelf');
  const id = (deps.randomId ?? (() => randomBytes(8).toString('hex')))();
  // A plain insert, never onConflictDoNothing: a collision would quietly send
  // the owner to someone else's poll, so it fails instead.
  await db
    .insert(polls)
    .values({ id, title: cleanTitle(title), games: slugs, closesAt: nowOf(deps) + POLL_DAYS * DAY_MS });
  return readPoll(deps, id, null);
}

/** A voter's name and id, checked: the boundary every write passes. */
function voter(rawId: unknown, rawName: unknown): { voterId: string; name: string } {
  if (typeof rawId !== 'string' || !ANON_RE.test(rawId)) throw new ApiError(400, 'invalid voterId');
  if (typeof rawName !== 'string' || !NAME_RE.test(rawName.trim())) {
    throw new ApiError(400, "Use a first name: letters, numbers, spaces and . ' - (up to 30)");
  }
  return { voterId: rawId, name: rawName.trim() };
}

function pollId(raw: unknown): string {
  if (typeof raw !== 'string' || !POLL_ID_RE.test(raw)) throw new ApiError(404, CLOSED);
  return raw;
}

export interface SetBallotInput {
  pollId: unknown;
  voterId: unknown;
  name: unknown;
  picks: unknown;
}

/** Sets this browser's whole ballot; empty picks withdraws it. A pick is a game of this poll, the owner's or an added one. */
export async function setBallot(deps: PollsDeps, input: SetBallotInput): Promise<PollView> {
  const id = pollId(input.pollId);
  const { voterId, name } = voter(input.voterId, input.name);
  if (!Array.isArray(input.picks) || input.picks.some((p: unknown) => typeof p !== 'string' || !POLL_KEY_RE.test(p))) {
    throw new ApiError(400, 'invalid picks');
  }
  const picks = [...new Set(input.picks as string[])];
  const db = await deps.db();
  const now = nowOf(deps);
  const [poll] = await db
    .select({ games: polls.games })
    .from(polls)
    .where(and(eq(polls.id, id), gt(polls.closesAt, now)));
  if (!poll) throw new ApiError(404, CLOSED);
  const added = await db.select({ key: pollGames.key }).from(pollGames).where(eq(pollGames.pollId, id));
  const known = new Set([...poll.games, ...added.map((a) => a.key)]);
  if (picks.some((p) => !known.has(p))) throw new ApiError(400, "Those games aren't in this poll");
  const open = and(eq(polls.id, id), gt(polls.closesAt, now));
  if (picks.length === 0) {
    await db
      .delete(pollBallots)
      .where(
        and(
          eq(pollBallots.pollId, id),
          eq(pollBallots.anonId, voterId),
          sql`EXISTS (SELECT 1 FROM ${polls} WHERE ${open})`,
        ),
      );
  } else {
    const source = db
      .select({
        pollId: sql<string>`${id}`.as('poll_id'),
        anonId: sql<string>`${voterId}`.as('anon_id'),
        name: sql<string>`${name}`.as('name'),
        picks: sql<string[]>`${JSON.stringify(picks)}`.as('picks'),
      })
      .from(polls)
      .where(open);
    const written = await db
      .insert(pollBallots)
      .select(source)
      .onConflictDoUpdate({
        target: [pollBallots.pollId, pollBallots.anonId],
        set: { name: sql`excluded.name`, picks: sql`excluded.picks` },
      })
      .returning({ anonId: pollBallots.anonId });
    // Nothing written: the poll closed since it was read.
    if (written.length === 0) throw new ApiError(404, CLOSED);
  }
  return readPoll(deps, id, voterId);
}

export interface SearchMatchView {
  id: number;
  name: string;
  year: number | null;
  players: string;
  dur: string;
  desc: string;
  img: string | null;
}

const QUERY_MAX = 80;

/** What each non-found outcome of BoardGameGeek says to a friend. */
function outage(
  outcome: Exclude<LookupResult['outcome'] | PollSearchResult['outcome'], 'found' | 'ambiguous' | 'no-match'>,
): ApiError {
  return new ApiError(
    503,
    outcome === 'unavailable'
      ? "BoardGameGeek didn't answer. Try again in a moment."
      : "Searching BoardGameGeek isn't available right now.",
  );
}

/** A friend's search for a game of their own: up to ten boardgames with their photo, players, time and a short description. */
export async function searchPollGames(deps: PollsDeps, rawQuery: unknown): Promise<SearchMatchView[]> {
  const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (query.length < 2 || query.length > QUERY_MAX) throw new ApiError(400, `Search for 2 to ${QUERY_MAX} characters`);
  if (!deps.search) throw new ApiError(503, "Searching BoardGameGeek isn't available right now.");
  const result = await deps.search(query);
  if (result.outcome === 'no-match') return [];
  if (result.outcome !== 'found') throw outage(result.outcome);
  return result.hits.map((h) => ({
    id: h.id,
    name: h.name,
    year: h.year ?? null,
    players: playersText(h.min, h.max),
    dur: timeText(h.mins),
    desc: h.desc,
    img: h.img ?? null,
  }));
}

export interface AddPollGameInput extends Pick<SetBallotInput, 'pollId' | 'voterId' | 'name'> {
  bggId: unknown;
}

/**
 * A friend adds a game found on BoardGameGeek. One already on the shelf is
 * added as that game's slug (its page uses the shelf's own data); any other as
 * `bgg:<id>` with what the server fetched itself, never what the browser sent.
 * A game already in the poll is a no-op.
 */
export async function addPollGame(deps: PollsDeps, input: AddPollGameInput): Promise<PollView> {
  const id = pollId(input.pollId);
  const { voterId, name } = voter(input.voterId, input.name);
  const bggId = input.bggId;
  if (typeof bggId !== 'number' || !Number.isInteger(bggId) || bggId < 1 || bggId > 999_999_999)
    throw new ApiError(400, 'invalid bggId');
  const db = await deps.db();
  const now = nowOf(deps);
  const open = and(eq(polls.id, id), gt(polls.closesAt, now));
  const [poll] = await db.select({ games: polls.games }).from(polls).where(open);
  if (!poll) throw new ApiError(404, CLOSED);

  const [shelf] = await db
    .select({ id: games.id, name: games.name, players: games.players, dur: games.dur })
    .from(games)
    .where(and(eq(games.bggId, bggId), eq(games.status, 'owned')));
  let row: { key: string; name: string; players: string; dur: string; img: string | null; awards: Honour[] };
  if (shelf) {
    if (poll.games.includes(shelf.id)) return readPoll(deps, id, voterId);
    row = {
      key: shelf.id,
      name: shelf.name,
      players: shelf.players ?? '',
      dur: shelf.dur ?? '',
      img: null,
      awards: [],
    };
  } else {
    if (!deps.lookupById) throw new ApiError(503, "Searching BoardGameGeek isn't available right now.");
    const found = await deps.lookupById(bggId);
    if (found.outcome === 'no-match' || found.outcome === 'ambiguous')
      throw new ApiError(404, 'BoardGameGeek has no such game');
    if (found.outcome !== 'found') throw outage(found.outcome);
    const d = found.details;
    if (!d.name) throw new ApiError(404, 'BoardGameGeek has no such game');
    row = {
      key: bggKey(bggId),
      name: d.name,
      players: playersText(d.min, d.max),
      dur: timeText(d.mins),
      img: d.img ?? null,
      awards: (d.honours ?? []).map((h) => ({ name: h.name, year: h.year ?? null, result: h.result })),
    };
  }
  const source = db
    .select({
      pollId: sql<string>`${id}`.as('poll_id'),
      key: sql<string>`${row.key}`.as('key'),
      name: sql<string>`${row.name}`.as('name'),
      players: sql<string>`${row.players}`.as('players'),
      dur: sql<string>`${row.dur}`.as('dur'),
      img: sql<string | null>`${row.img}`.as('img'),
      awards: sql<Honour[]>`${JSON.stringify(row.awards)}`.as('awards'),
      addedBy: sql<string>`${name}`.as('added_by'),
    })
    .from(polls)
    .where(open);
  await db.insert(pollGames).select(source).onConflictDoNothing();
  return readPoll(deps, id, voterId);
}
