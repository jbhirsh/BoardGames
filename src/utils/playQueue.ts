/**
 * The phone's play queue (#627), oldest first, in localStorage via PlayLogContext. Pure. One item
 * per play, latest winning:
 * - edits of unsent saves change the save;
 * - deletes of unsent saves remove it, since the server forgets deletes and a late save would
 *   revive it;
 * - later edits or deletes replace.
 *
 * The `busy` first item stays, maybe already received.
 */

/** The longest name the log takes, a pad's box's (PlayerNames.tsx); api/_db/validation.ts's PLAY_NAME_MAX. */
export const PLAY_NAME_MAX = 24;

/** A name as the log takes it: no control characters, no spaces at the ends, cut to its longest. */
export const logName = (name: string): string =>
  name
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, PLAY_NAME_MAX)
    .trim();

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
  /** Which campaign game was tried, and the house rules used; a campaign's plays alone have them. */
  chapter?: string;
  houseRules?: string[];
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
    // What the edit leaves out (a campaign game, house rules) stays as the save had it.
    const play = { ...waiting.play, ...item.play };
    return [...fixed, ...rest.map((q, i) => (i === at ? { kind: 'log' as const, play } : q))];
  }
  if (waiting?.kind === 'edit' && item.kind === 'edit')
    return [...fixed, ...others, { kind: 'edit', play: { ...waiting.play, ...item.play } }];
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
    (r.chapter === undefined || typeof r.chapter === 'string') &&
    (r.houseRules === undefined ||
      (Array.isArray(r.houseRules) && (r.houseRules as unknown[]).every((n) => typeof n === 'string'))) &&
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
