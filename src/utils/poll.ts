import type { Award, FilterState, Game } from '../data/types';
import { tableOf } from './filterGames';
import { parseSearch } from './searchQuery';

// A game night poll's (#291) games, tickers and order, from the answer and collection. Pure.

/** The parts of a poll's answer these work from (client/pollApi.ts's PollData has them, among others). */
interface PollLike {
  games: readonly string[];
  addedGames: readonly {
    key: string;
    name: string;
    players: string;
    dur: string;
    img: string | null;
    awards: readonly { name: string; year: number | null; result: string }[];
    addedBy: string;
  }[];
  ballots: readonly { name: string; picks: readonly string[] }[];
}

/** The filters a poll was made from, as the API has them: 0, [] and "" for any. */
export interface PollFilters {
  players: number;
  maxMins: number;
  exactMins: number;
  keywords: string[];
  search: string;
}

/** The filter bar as it stands, to store with a new poll. Players, time and keywords typed in the search count. */
export function pollFilters(state: FilterState): PollFilters {
  const { players, duration, exactMins } = tableOf(state);
  const parsed = parseSearch(state.search);
  return {
    players,
    maxMins: duration === 'all' ? 0 : duration,
    exactMins: exactMins ?? 0,
    keywords: [...new Set([...state.keywords, ...parsed.keywords])],
    search: parsed.phrases.join(' '),
  };
}

/** One game on the poll page, from the shelf or added by a friend. */
export interface PollEntry {
  key: string;
  name: string;
  players: string;
  dur: string;
  /** The shelf's one line for it; an added game has none. */
  short: string | null;
  /** The shelf game, for More's write-up and difficulty; null for added games. */
  game: Game | null;
  img: string | undefined;
  awards: Award[];
  /** Who added it, for a game that came from BoardGameGeek. */
  addedBy: string | null;
}

const fromShelf = (g: Game): PollEntry => ({
  key: g.slug,
  name: g.name,
  players: g.players,
  dur: g.dur,
  short: g.short || null,
  game: g,
  img: g.img,
  awards: g.awards ?? [],
  addedBy: null,
});

/** An entry's id where a game's slug goes: an added game's key has a colon, which a CSS name can't. */
export const pollSlug = (entry: Pick<PollEntry, 'key'>): string => entry.key.replace(':', '-');

/** An entry as the collection's views draw a game. A friend's addition has only what BoardGameGeek gave. */
export function pollGame(entry: PollEntry): Game {
  if (entry.game) return entry.game;
  const [min = 0, max = min] = (entry.players.match(/\d+/g) ?? []).map(Number);
  return {
    slug: pollSlug(entry),
    name: entry.name,
    players: entry.players,
    dur: entry.dur,
    min,
    max,
    mins: 0,
    desc: '',
    short: entry.addedBy ? `Added by ${entry.addedBy}` : '',
    yt: '',
    kw: [],
    group: 'party',
    detail: [],
    img: entry.img,
    awards: entry.awards,
  };
}

/**
 * The owner's order, then added games. Slugs gone from the collection drop; shelf games show as
 * shelved; duplicates once.
 */
export function pollEntries(poll: PollLike, collection: readonly Game[]): PollEntry[] {
  const shelf = new Map(collection.map((g) => [g.slug, g]));
  const seen = new Set<string>();
  const out: PollEntry[] = [];
  const push = (entry: PollEntry | null) => {
    if (entry && !seen.has(entry.key)) {
      seen.add(entry.key);
      out.push(entry);
    }
  };
  for (const slug of poll.games) {
    const game = shelf.get(slug);
    push(game ? fromShelf(game) : null);
  }
  for (const added of poll.addedGames) {
    const game = shelf.get(added.key);
    push(
      game
        ? fromShelf(game)
        : added.key.startsWith('bgg:')
          ? {
              key: added.key,
              name: added.name,
              players: added.players,
              dur: added.dur,
              short: null,
              game: null,
              img: added.img ?? undefined,
              awards: added.awards.map((a) => ({
                name: a.name,
                result: a.result,
                ...(a.year === null ? {} : { year: a.year }),
              })),
              addedBy: added.addedBy,
            }
          : null,
    );
  }
  return out;
}

/** A ballot as it arrives: while names are masked, `alias` is the character it shows as. */
interface Voted {
  name: string;
  picks: readonly string[];
  alias?: string | null;
}

/** All ballots, with the caller's own only if it has ticks. */
export function allBallots(poll: PollLike, mine: (Voted & { picks: string[] }) | null): readonly Voted[] {
  return mine && mine.picks.length > 0 ? [...poll.ballots, mine] : poll.ballots;
}

/** What a ballot is called: its character while masked, else the name given. */
const shownAs = (b: Voted): string => b.alias || b.name || 'Anonymous';

/** Who ticked each game, by its key, names in the order the ballots come. */
export function votersByKey(ballots: readonly Voted[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const b of ballots) for (const key of b.picks) out.set(key, [...(out.get(key) ?? []), shownAs(b)]);
  return out;
}

/** The games in order, most-voted first and, among equals, in their own order. Called once when the page opens: ticks after that don't move a card. */
export function orderKeys(entries: readonly PollEntry[], voters: ReadonlyMap<string, string[]>): string[] {
  return entries
    .map((e, i) => ({ key: e.key, n: voters.get(e.key)?.length ?? 0, i }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((e) => e.key);
}

/** The game or games with the most votes, and how many: none while nobody has voted. */
export function leaders(
  entries: readonly PollEntry[],
  voters: ReadonlyMap<string, string[]>,
): { names: string[]; votes: number } {
  const top = Math.max(0, ...entries.map((e) => voters.get(e.key)?.length ?? 0));
  if (top === 0) return { names: [], votes: 0 };
  return { names: entries.filter((e) => (voters.get(e.key)?.length ?? 0) === top).map((e) => e.name), votes: top };
}

/** Whether `picks` holds `key`, as a new list with it ticked or unticked. */
export const toggled = (picks: readonly string[], key: string): string[] =>
  picks.includes(key) ? picks.filter((p) => p !== key) : [...picks, key];
