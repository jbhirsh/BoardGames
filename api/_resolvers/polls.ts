// Game night polls (#291). Anyone with the link (random id) ticks games, with or without a first name. Once one voter
// has none, every name is answered as a Clue character. One ballot per browser id; anyone may add BGG games.
// Owner's choices: closed after 7 days, no sweep, removal, caps or rate limits. Writes need an open poll, and a
// reused slug shows old picks: accepted.

import { randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { ANON_RE, optionalAnonId } from '../_lib/ids.js';
import { isVoterName } from '../_lib/limits.js';
import {
  POLL_GAMES_MAX,
  POLL_ID_RE,
  POLL_KEY_RE,
  aliasFor,
  bggKey,
  cleanFilters,
  cleanTitle,
  jpegBytes,
  playersText,
  timeText,
  POLL_DAYS,
  type PollFilters,
} from '../_lib/polls.js';
import { SLUG_RE } from '../_lib/slug.js';
import type { LookupResult, PollSearchResult } from '../_lib/bgg.js';
import { games, pollBallots, pollGames, pollImages, polls } from '../_db/schema.js';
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
  /** The character this ballot shows as while names are masked, else null. */
  alias: string | null;
}

export interface PollView {
  id: string;
  title: string;
  games: string[];
  addedGames: PollGameView[];
  closesAt: number;
  filters: PollFilters | null;
  /** Someone voted anonymously, so nobody's name is answered. */
  masked: boolean;
  ballots: BallotView[];
  mine: BallotView | null;
}

const CLOSED = 'This poll has closed, or the link is wrong';
const DAY_MS = 24 * 60 * 60 * 1000;

const nowOf = (deps: PollsDeps) => (deps.now ?? Date.now)();

/** The three reads a poll is answered from, unsent, so a write can be batched with them. */
const pollReads = (db: LibSQLDatabase, id: string, now: number) =>
  [
    db
      .select()
      .from(polls)
      .where(and(eq(polls.id, id), gt(polls.closesAt, now))),
    db.select().from(pollBallots).where(eq(pollBallots.pollId, id)),
    db.select().from(pollGames).where(eq(pollGames.pollId, id)),
  ] as const;

/** Each ballot's seat; one without takes the lowest free, in the order of its id, which is random. */
function seatsOf(ballots: readonly (typeof pollBallots.$inferSelect)[]): Map<string, number> {
  const taken = new Set(ballots.map((b) => b.seat));
  const seats = new Map<string, number>();
  let free = 0;
  for (const b of [...ballots].sort((a, z) => a.anonId.localeCompare(z.anonId))) {
    let seat = b.seat;
    if (seat === null) {
      while (taken.has(free)) free += 1;
      seat = free;
      taken.add(seat);
    }
    seats.set(b.anonId, seat);
  }
  return seats;
}

/**
 * The poll `pollReads` read as `voterId` sees it, never answering voter ids: `mine` is theirs,
 * `ballots` others'. NOT_FOUND alike for missing or closed.
 */
function pollView(
  [poll]: (typeof polls.$inferSelect)[],
  ballots: (typeof pollBallots.$inferSelect)[],
  added: (typeof pollGames.$inferSelect)[],
  voterId: string | null,
): PollView {
  if (!poll) throw new ApiError(404, CLOSED);
  // Masked here, not on the page, so a name never leaves the server once anyone is anonymous.
  const masked = ballots.some((b) => b.name === '');
  const seats = seatsOf(ballots);
  const view = (b: (typeof ballots)[number]): BallotView => {
    const alias = masked ? aliasFor(seats.get(b.anonId) ?? 0) : null;
    return { name: alias ?? b.name, picks: b.picks, alias };
  };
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
    filters: poll.filters,
    masked,
    ballots: ballots
      .filter((b) => b !== mine)
      .map(view)
      .sort((a, b) => a.name.localeCompare(b.name)),
    // Their own name is theirs to see; `alias` says who they show as.
    mine: mine ? { ...view(mine), name: mine.name } : null,
  };
}

/** A poll as `voterId` sees it; NOT_FOUND alike for malformed, missing or closed. */
export async function readPoll(deps: PollsDeps, rawId: unknown, rawVoterId: unknown): Promise<PollView> {
  if (typeof rawId !== 'string' || !POLL_ID_RE.test(rawId)) throw new ApiError(404, CLOSED);
  const db = await deps.db();
  const [poll, ballots, added] = await db.batch(pollReads(db, rawId, nowOf(deps)));
  return pollView(poll, ballots, added, optionalAnonId(rawVoterId));
}

export interface CreatePollInput {
  title: unknown;
  games: unknown;
  filters?: PollFilters | null;
  /** The link preview's picture, a base64 JPEG; none shows the site's own. */
  image?: string | null;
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
  const filters = cleanFilters(input.filters);
  if (filters === undefined) throw new ApiError(400, 'invalid filters');
  const jpeg = input.image ? jpegBytes(input.image) : null;
  if (input.image && !jpeg) throw new ApiError(400, 'invalid picture');
  const db = await deps.db();
  const owned = await db
    .select({ id: games.id })
    .from(games)
    .where(and(inArray(games.id, slugs), eq(games.status, 'owned')));
  if (owned.length !== slugs.length) throw new ApiError(400, 'Some of those games are no longer on the shelf');
  const id = (deps.randomId ?? (() => randomBytes(8).toString('hex')))();
  // A plain insert, never onConflictDoNothing: a collision would quietly send
  // the owner to someone else's poll, so it fails instead.
  const now = nowOf(deps);
  await db.batch([
    db
      .insert(polls)
      .values({ id, title: cleanTitle(title), games: slugs, closesAt: now + POLL_DAYS * DAY_MS, filters }),
    ...(jpeg ? [db.insert(pollImages).values({ pollId: id, jpeg })] : []),
  ]);
  const [poll, ballots, added] = await db.batch(pollReads(db, id, now));
  return pollView(poll, ballots, added, null);
}

/** A voter's name ("" for anonymous) and id, checked: the boundary every write passes. */
function voter(rawId: unknown, rawName: unknown): { voterId: string; name: string } {
  if (typeof rawId !== 'string' || !ANON_RE.test(rawId)) throw new ApiError(400, 'invalid voterId');
  if (typeof rawName !== 'string' || !isVoterName(rawName.trim())) {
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

/**
 * The lowest round of six with a free character, one of its free ones at random. Read inside the insert, which SQLite
 * runs one at a time, so two first ticks never share a character.
 */
const freeSeat = (id: string) => sql<number>`(
  WITH RECURSIVE seats(n) AS (
    SELECT 0 UNION ALL SELECT n + 1 FROM seats
    WHERE n < (SELECT count(*) FROM ${pollBallots} WHERE ${pollBallots.pollId} = ${id}) + 5
  )
  SELECT n FROM seats
  WHERE n NOT IN (SELECT seat FROM ${pollBallots} WHERE ${pollBallots.pollId} = ${id} AND seat IS NOT NULL)
  ORDER BY n / 6, random() LIMIT 1
)`;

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
  const open = and(eq(polls.id, id), gt(polls.closesAt, now));
  const [[poll], added] = await db.batch([
    db.select({ games: polls.games }).from(polls).where(open),
    db.select({ key: pollGames.key }).from(pollGames).where(eq(pollGames.pollId, id)),
  ]);
  if (!poll) throw new ApiError(404, CLOSED);
  const known = new Set([...poll.games, ...added.map((a) => a.key)]);
  if (picks.some((p) => !known.has(p))) throw new ApiError(400, "Those games aren't in this poll");
  const source = db
    .select({
      pollId: sql<string>`${id}`.as('poll_id'),
      anonId: sql<string>`${voterId}`.as('anon_id'),
      name: sql<string>`${name}`.as('name'),
      picks: sql<string[]>`${JSON.stringify(picks)}`.as('picks'),
      seat: freeSeat(id).as('seat'),
    })
    .from(polls)
    .where(open);
  const write =
    picks.length === 0
      ? db
          .delete(pollBallots)
          .where(
            and(
              eq(pollBallots.pollId, id),
              eq(pollBallots.anonId, voterId),
              sql`EXISTS (SELECT 1 FROM ${polls} WHERE ${open})`,
            ),
          )
      : db
          .insert(pollBallots)
          .select(source)
          .onConflictDoUpdate({
            target: [pollBallots.pollId, pollBallots.anonId],
            set: { name: sql`excluded.name`, picks: sql`excluded.picks` },
          });
  // Read back in the write's batch: a poll closed since it was read writes nothing and is refused.
  const [, current, ballots, joined] = await db.batch([write, ...pollReads(db, id, now)]);
  return pollView(current, ballots, joined, voterId);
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

/**
 * A friend's search: up to ten boardgames. Unlimited by the owner's choice, though a loop could
 * get the shared BGG token refused, stopping her lookups too.
 */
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
 * A friend adds a BGG game: a shelf game as its slug, else `bgg:<id>` with server-fetched data.
 * Already added is a no-op.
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
  const [[poll], [shelf]] = await db.batch([
    db.select({ games: polls.games }).from(polls).where(open),
    db
      .select({ id: games.id, name: games.name, players: games.players, dur: games.dur })
      .from(games)
      .where(and(eq(games.bggId, bggId), eq(games.status, 'owned'))),
  ]);
  if (!poll) throw new ApiError(404, CLOSED);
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
  const [, current, ballots, added] = await db.batch([
    db.insert(pollGames).select(source).onConflictDoNothing(),
    ...pollReads(db, id, now),
  ]);
  return pollView(current, ballots, added, voterId);
}
