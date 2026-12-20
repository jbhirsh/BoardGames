/**
 * The play log's queue on the phone (#627): the saves, edits and deletes of
 * logged plays still to send, oldest first, kept in localStorage by
 * context/PlayLogContext.tsx and sent one at a time. Pure: what goes in, what
 * comes out, no storage or network.
 *
 * Each play has at most one item waiting, the latest winning:
 *   - an edit of a play whose save hasn't gone yet changes that save;
 *   - a delete of a play whose save hasn't gone yet takes the save out, and
 *     nothing is sent, which is how a quick Undo never reaches the server
 *     (the server remembers no deleted play, so a save sent after its delete
 *     would bring it back);
 *   - a later edit or delete of a sent play replaces the one waiting.
 * The item being sent (`busy`, always the first) is left as it is, as it may
 * already have reached the server: what follows it is queued behind it.
 */

/** The longest name the log takes, a pad's box's (PlayerNames.tsx); api/_db/validation.ts's PLAY_NAME_MAX. */
export const PLAY_NAME_MAX = 24;

/** One player as the log keeps them: a total or none, and whether they won. */
export interface LoggedPlayer {
  name: string;
  score: number | null;
  won: boolean;
}

/** A play as the page sends it; `part` is '' for the game itself. */
export interface LoggedPlay {
  id: string;
  gameId: string;
  part: string;
  /** The phone's own day, YYYY-MM-DD. */
  playedOn: string;
  players: LoggedPlayer[];
}

export type QueueItem =
  { kind: 'log'; play: LoggedPlay } | { kind: 'edit'; play: LoggedPlay } | { kind: 'delete'; id: string };

/** The play an item is about. */
export const idOf = (item: QueueItem): string => (item.kind === 'delete' ? item.id : item.play.id);

/**
 * The queue with `item` added (see the header). `busy` says the first item
 * is on its way, so it stays as it is.
 */
export function enqueue(queue: readonly QueueItem[], item: QueueItem, busy: boolean): QueueItem[] {
  const id = idOf(item);
  const fixed = busy ? queue.slice(0, 1) : [];
  const rest = busy ? queue.slice(1) : queue;
  const at = rest.findIndex((q) => idOf(q) === id);
  // None when `at` is -1.
  const waiting: QueueItem | undefined = rest[at];
  const others = rest.filter((_, i) => i !== at);
  // A save not sent yet: an edit changes it, a delete takes it away.
  if (waiting?.kind === 'log') {
    if (item.kind === 'delete') return [...fixed, ...others];
    return [...fixed, ...rest.map((q, i) => (i === at ? { kind: 'log' as const, play: item.play } : q))];
  }
  return [...fixed, ...others, item];
}

/** Whether anything about play `id` is still waiting to go. */
export const waitingFor = (queue: readonly QueueItem[], id: string): boolean => queue.some((q) => idOf(q) === id);

const isPlayer = (p: unknown): p is LoggedPlayer => {
  const r = p as Record<string, unknown>;
  return typeof r.name === 'string' && (r.score === null || typeof r.score === 'number') && typeof r.won === 'boolean';
};

const isPlay = (p: unknown): p is LoggedPlay => {
  const r = p as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.gameId === 'string' &&
    typeof r.part === 'string' &&
    typeof r.playedOn === 'string' &&
    Array.isArray(r.players) &&
    r.players.every(isPlayer)
  );
};

const isItem = (q: unknown): q is QueueItem => {
  const r = q as Record<string, unknown>;
  if (r.kind === 'delete') return typeof r.id === 'string';
  return (r.kind === 'log' || r.kind === 'edit') && isPlay(r.play);
};

/** The queue as stored, keeping only the items this page could have written; none for anything else. */
export function readQueue(stored: unknown): QueueItem[] {
  try {
    return Array.isArray(stored) ? stored.filter(isItem) : [];
  } catch {
    // A null inside the list throws on its fields: the list is none of ours.
    return [];
  }
}

/** The local calendar day of `at`, as YYYY-MM-DD: the day a play was played where it was played. */
export function localDay(at: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}
