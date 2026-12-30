/**
 * The owner's play log view (#627), for PlaysPage, GamePopup, the stats page and the dusty shelf. Server plays are overlaid with
 * unsent ones (utils/playQueue.ts). Days read against a passed-in today. Pure.
 */

import { must } from '../../shared/must';
import { idOf, type LoggedPlay, type LoggedPlayer, type QueueItem } from './playQueue';

/** A log page play: the server's, with first-save ms, or one still on the phone. */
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

/** Newest first: later day, then later save, unsent before sent. */
function newestFirst(a: ShownPlay, b: ShownPlay): number {
  if (a.playedOn !== b.playedOn) return b.playedOn.localeCompare(a.playedOn);
  return (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity);
}

/**
 * Server plays with the queue overlaid in order. Saves add or replace (sent, answer unread). Edits
 * change date, part and players; deletes remove. Newest first.
 */
export function withPending(plays: readonly ShownPlay[], pending: readonly QueueItem[]): ShownPlay[] {
  const byId = new Map(plays.map((p) => [p.id, p]));
  for (const item of pending) {
    const was = byId.get(idOf(item));
    if (item.kind === 'delete') byId.delete(item.id);
    else if (item.kind === 'log') byId.set(item.play.id, { ...item.play, createdAt: was?.createdAt ?? null });
    // An edit keeps its play's game and first save; one of a play the server doesn't list is left out.
    else if (was) byId.set(was.id, { ...was, ...item.play, gameId: was.gameId, createdAt: was.createdAt });
  }
  return [...byId.values()].sort(newestFirst);
}

/** The players with the winners first, each side in the order they were played in. */
export const winnersFirst = <P extends Pick<LoggedPlayer, 'won'>>(players: readonly P[]): P[] => [
  ...players.filter((p) => p.won),
  ...players.filter((p) => !p.won),
];

/** The months, January first. */
export const MONTHS = [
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
      const name = must(MONTHS[Number(key.slice(5, 7)) - 1], 'month name');
      month = { key, label: key.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${key.slice(0, 4)}`, plays: [] };
      months.push(month);
    }
    month.plays.push(play);
  }
  return months;
}

/** "Dec 14", with the year after it for a day of another year than today's. */
function shortDate(day: string, today: string): string {
  const month = must(MONTHS[Number(day.slice(5, 7)) - 1], 'month name').slice(0, 3);
  const date = `${month} ${Number(day.slice(8, 10))}`;
  return day.slice(0, 4) === today.slice(0, 4) ? date : `${date}, ${day.slice(0, 4)}`;
}

/** A play's day in the log's list: "Today", else "Dec 14". */
export const playDay = (day: string, today: string): string => (day === today ? 'Today' : shortDate(day, today));

/** A play nobody won: a co-op game the table lost. */
export const lostTogether = (play: Pick<ShownPlay, 'players'>): boolean => play.players.every((p) => !p.won);

/** "3 wins", "1 win". */
export const countOf = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "3 plays", "1 play". */
export const playsCount = (n: number): string => countOf(n, 'play');

/** A game's key among the plays, or its part's (one of a deck's games). */
export const playKey = (gameId: string, part = ''): string => (part ? `${gameId}/${part}` : gameId);

/** Whole days from one day to another. */
export const daysBetween = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Whole months from one day to a later one. */
export function monthsBetween(from: string, to: string): number {
  const months = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
  return Math.max(0, months(to) - months(from) - Number(to.slice(8) < from.slice(8)));
}

/** How long ago a day was: "today", "yesterday", "5 days ago", "3 weeks ago", "7 months ago", "2 years ago". */
export function agoWords(day: string, today: string): string {
  const days = daysBetween(day, today);
  const months = monthsBetween(day, today);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (months === 0) return `${Math.floor(days / 7)} weeks ago`;
  return months < 24 ? `${countOf(months, 'month')} ago` : `${Math.floor(months / 12)} years ago`;
}

/** "Last played 5 days ago". */
export const lastPlayed = (day: string, today: string): string => `Last played ${agoWords(day, today)}`;
