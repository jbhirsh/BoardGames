import type { Award, Game } from '../data/types';

// What a game night poll (#291) shows, worked out from the poll's answer and
// the collection: each game of it, who ticked it, and in what order. Pure: no
// network, storage or clock.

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

/** One game on the poll page, from the shelf or added by a friend. */
export interface PollEntry {
  key: string;
  name: string;
  players: string;
  dur: string;
  /** The shelf's one line for it; an added game has none. */
  short: string | null;
  /** The shelf's own game, whose write-up a card's More opens and whose difficulty it shows, as the collection's card does; null for an added game. */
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

/**
 * Every game of the poll in the owner's order, then the added ones: a slug the
 * collection no longer has (the game was removed or moved) is dropped, a game
 * on the shelf shows as the shelf has it, and one in both lists shows once.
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

/** Everyone's ballot as the page shows it: the caller's own among the others, unless it holds no tick (a voter who took theirs all back has voted for nothing). */
export function allBallots(poll: PollLike, mine: { name: string; picks: string[] } | null) {
  return mine && mine.picks.length > 0 ? [...poll.ballots, mine] : poll.ballots;
}

/** Who ticked each game, by its key, names in the order the ballots come. */
export function votersByKey(ballots: readonly { name: string; picks: readonly string[] }[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const b of ballots) for (const key of b.picks) out.set(key, [...(out.get(key) ?? []), b.name]);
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
