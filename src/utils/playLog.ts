/**
 * The play log as the owner reads it (#627): the log page's list
 * (components/PlaysPage.tsx) and a game's pop-up line (GamePopup). Pure:
 * the plays the server answered, what this phone still has to send
 * (utils/playQueue.ts) laid over them, and how a day reads, from the day
 * the caller says is today. No clock, storage or network.
 */

import { idOf, type LoggedPlay, type LoggedPlayer, type QueueItem } from './playQueue';

/** A play as the log page lists it: the server's, with when it was first saved (ms), or one still on the phone. */
export interface ShownPlay extends LoggedPlay {
  /** When the server first saved it; none for a play this phone hasn't sent yet. */
  createdAt: number | null;
}

/** One month of the list: its heading and its plays, newest first. */
export interface PlayMonth {
  /** YYYY-MM. */
  key: string;
  /** "December", or "December 2025" for a month of another year than today's. */
  label: string;
  plays: ShownPlay[];
}

/** Newest first: the later day, then on one day the later save, a play not sent yet before any that was. */
function newestFirst(a: ShownPlay, b: ShownPlay): number {
  if (a.playedOn !== b.playedOn) return b.playedOn.localeCompare(a.playedOn);
  return (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity);
}

/**
 * The server's plays with what this phone hasn't sent yet laid over them, in
 * the queue's order: a save adds its play (or replaces it, when the server
 * already has it: it was sent, and its answer hasn't been read), an edit
 * replaces its play's date, part and players, and a delete takes its play
 * away. Newest first.
 */
export function withPending(plays: readonly ShownPlay[], pending: readonly QueueItem[]): ShownPlay[] {
  const byId = new Map(plays.map((p) => [p.id, p]));
  for (const item of pending) {
    const was = byId.get(idOf(item));
    if (item.kind === 'delete') byId.delete(item.id);
    else if (item.kind === 'log') byId.set(item.play.id, { ...item.play, createdAt: was?.createdAt ?? null });
    // An edit keeps its play's game and first save; one of a play the server doesn't list is left out.
    else if (was) byId.set(was.id, { ...item.play, gameId: was.gameId, createdAt: was.createdAt });
  }
  return [...byId.values()].sort(newestFirst);
}

/** The players with the winners first, each side in the order they were played in. */
export const winnersFirst = <P extends Pick<LoggedPlayer, 'won'>>(players: readonly P[]): P[] => [
  ...players.filter((p) => p.won),
  ...players.filter((p) => !p.won),
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The plays (newest first) by the month they were played in. */
export function byMonth(plays: readonly ShownPlay[], today: string): PlayMonth[] {
  const months: PlayMonth[] = [];
  for (const play of plays) {
    const key = play.playedOn.slice(0, 7);
    let month = months.at(-1);
    if (month?.key !== key) {
      const name = MONTHS[Number(key.slice(5, 7)) - 1];
      month = { key, label: key.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${key.slice(0, 4)}`, plays: [] };
      months.push(month);
    }
    month.plays.push(play);
  }
  return months;
}

/** A YYYY-MM-DD day as a count of days, to take one from another. */
const dayNumber = (day: string) =>
  Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000;

/** "Dec 14", with the year after it for a day of another year than today's. */
function shortDate(day: string, today: string): string {
  const month = MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3);
  const date = `${month} ${Number(day.slice(8, 10))}`;
  return day.slice(0, 4) === today.slice(0, 4) ? date : `${date}, ${day.slice(0, 4)}`;
}

/** A play's day in the log's list: "Today", else "Dec 14". */
export const playDay = (day: string, today: string): string => (day === today ? 'Today' : shortDate(day, today));

/** The days within which a last play is counted in days; after four weeks it reads as its date. */
const DAYS_COUNTED = 28;

/** When a game was last played, in its pop-up's line: "today", "yesterday", "5 days ago", then "Nov 2" after four weeks. */
export function lastPlayed(day: string, today: string): string {
  const ago = dayNumber(today) - dayNumber(day);
  if (ago <= 0) return 'today';
  if (ago === 1) return 'yesterday';
  if (ago < DAYS_COUNTED) return `${ago} days ago`;
  return shortDate(day, today);
}

/** "3 plays", "1 play". */
export const playsCount = (n: number): string => `${n} ${n === 1 ? 'play' : 'plays'}`;
