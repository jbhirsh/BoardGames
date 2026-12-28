/**
 * The play log as numbers, for the owner's stats page and dusty shelf. Plays come newest first
 * (utils/playLog.ts). Days read against a passed-in today. Pure.
 */

import type { Game } from '../data/types';
import { playGameOf, type PlayGame } from './playGames';
import {
  agoWords,
  countOf,
  daysBetween,
  lostTogether,
  MONTHS,
  monthsBetween,
  playDay,
  playKey,
  type ShownPlay,
} from './playLog';
import { nameKey } from './playerNames';

/** Which plays the stats page counts. */
export type StatsRange = 'month' | 'year' | 'all';

/** The plays of `today`'s month or year, or all of them. */
export function playsIn(plays: readonly ShownPlay[], range: StatsRange, today: string): ShownPlay[] {
  const from = { month: today.slice(0, 7), year: today.slice(0, 4), all: '' }[range];
  return plays.filter((p) => p.playedOn.startsWith(from));
}

/** The range in the page's summary: "in April", "in 2027", "since Dec 20". */
export function rangeWords(range: StatsRange, first: string, today: string): string {
  if (range === 'month') return `in ${MONTHS[Number(today.slice(5, 7)) - 1]}`;
  return range === 'year' ? `in ${today.slice(0, 4)}` : `since ${playDay(first, today).replace('Today', 'today')}`;
}

/** "Jess", "Jess and Sam", "Jess, Sam and Priya". */
export const listNames = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** A game with its plays, newest first. */
export interface PlayedGame {
  key: string;
  game: PlayGame;
  plays: ShownPlay[];
}

/** Every game played: most plays first, and the latest out first of those level. */
export function gamesPlayed(plays: readonly ShownPlay[], collection: readonly Game[]): PlayedGame[] {
  const games = new Map<string, PlayedGame>();
  for (const play of plays) {
    const key = playKey(play.gameId, play.part);
    const was = games.get(key);
    if (was) was.plays.push(play);
    else games.set(key, { key, game: playGameOf(collection, play.gameId, play.part), plays: [play] });
  }
  // Newest first already, and sorting keeps that order for games level on plays.
  return [...games.values()].sort((a, b) => b.plays.length - a.plays.length);
}

/** Where a game stands in the list by plays: "Most played", "Joint most played", "Number 3 at our table". */
export function placeWords(games: readonly PlayedGame[], at: PlayedGame): string {
  const above = games.filter((g) => g.plays.length > at.plays.length).length;
  if (above > 0) return `Number ${above + 1} at our table`;
  return games.filter((g) => g.plays.length === at.plays.length).length > 1 ? 'Joint most played' : 'Most played';
}

/** A person's wins, of the games where one side beats another. */
export interface Standing {
  /** Names that differ only in case or spaces are one person (utils/playerNames.ts). */
  key: string;
  /** As last written. */
  name: string;
  wins: number;
  played: number;
  /** How many people have more wins: 0 wears the crown. */
  rank: number;
}

/** Who wins, best first. In a team game every winner gets the win. Give it no co-op plays. */
export function standings(plays: readonly ShownPlay[]): Standing[] {
  const people = new Map<string, Omit<Standing, 'rank'>>();
  for (const { name, won } of plays.flatMap((p) => p.players)) {
    const key = nameKey(name);
    const was = people.get(key) ?? { key, name: name.trim(), wins: 0, played: 0 };
    people.set(key, { ...was, wins: was.wins + Number(won), played: was.played + 1 });
  }
  const all = [...people.values()];
  return all
    .map((p) => ({ ...p, rank: all.filter((o) => o.wins > p.wins).length }))
    .sort((a, b) => b.wins - a.wins || a.played - b.played || a.name.localeCompare(b.name, 'en'));
}

/** Everyone in the log, in the order they first played, so a person keeps one colour. */
export const peopleInOrder = (plays: readonly ShownPlay[]): string[] => [
  ...new Set([...plays].reverse().flatMap((p) => p.players.map((x) => nameKey(x.name)))),
];

/** The podium's heading: who has the crown. */
export function crownWords(people: readonly Standing[]): string {
  const leaders = people.filter((p) => p.rank === 0);
  if (leaders.every((p) => p.wins === 0)) return 'No crown yet';
  if (leaders.length === 1) return `${leaders[0].name} wears the crown`;
  return leaders.length === 2 ? `${listNames(leaders.map((p) => p.name))} share the crown` : 'Too close to call';
}

/** Who wins one game most, for its line under the name; '' when nobody stands out. */
export function championWords(game: PlayedGame): string {
  if (game.game.coop) return '';
  const top = standings(game.plays).filter((p) => p.rank === 0);
  const most = top[0]?.wins ?? 0;
  if (most < 2 || top.length > 2) return '';
  if (top.length === 2) return `${listNames(top.map((p) => p.name))} have won ${most} each. `;
  return `${top[0].name} wins it most, ${most === 2 ? 'twice' : `${most} times`}. `;
}

/** The game a person wins most, with their wins and plays there; null before their first win. */
export function bestGame(person: string, games: readonly PlayedGame[]) {
  const theirs = games.flatMap(({ game, plays }) => {
    const mine = plays.flatMap((p) => p.players).filter((x) => nameKey(x.name) === person);
    const wins = mine.filter((x) => x.won).length;
    return wins > 0 ? [{ game, wins, played: mine.length }] : [];
  });
  return theirs.sort((a, b) => b.wins - a.wins || a.played - b.played)[0] ?? null;
}

/** The co-op games: how many the table won, of how many, most won first. */
export function coopResults(games: readonly PlayedGame[]) {
  const results = games
    .filter((g) => g.game.coop)
    .map(({ key, game, plays }) => ({
      key,
      game,
      played: plays.length,
      wins: plays.filter((p) => !lostTogether(p)).length,
    }))
    .sort((a, b) => b.wins - a.wins);
  return {
    games: results,
    wins: results.reduce((n, g) => n + g.wins, 0),
    played: results.reduce((n, g) => n + g.played, 0),
  };
}

/** "3 team wins", or "Won 2 of 3" once the table has lost there. */
export const teamWords = (wins: number, played: number): string =>
  wins === played ? countOf(wins, 'team win') : `Won ${wins} of ${played}`;

/** A play in the first few's list: "Won together", "Lost together", "Jess and Sam won". */
export function resultWords(play: ShownPlay, coop: boolean): string {
  if (lostTogether(play)) return coop ? 'Lost together' : 'Nobody won';
  return coop ? 'Won together' : `${listNames(play.players.filter((p) => p.won).map((p) => p.name))} won`;
}

const FEW = ['No', 'One', 'Two', 'Three', 'Four'];

/** The headline over the first few plays: "Four plays in, and everyone's won one". */
export function firstPlaysWords(plays: readonly ShownPlay[]): string {
  if (plays.length === 0) return 'Your first play starts the count';
  const start = `${FEW[plays.length]} ${plays.length === 1 ? 'play' : 'plays'} in`;
  return plays.length > 1 && standings(plays).every((p) => p.wins > 0) ? `${start}, and everyone's won one` : start;
}

/** How many tiers of box each tower has: one a play, scaled down once the tallest would leave the page. */
export function towerTiers(count: number, tallest: number): number {
  return tallest <= MOST_TIERS ? count : Math.max(1, Math.round((count * MOST_TIERS) / tallest));
}
const MOST_TIERS = 40;

/** A tier's height in px: 13, or less where the tallest tower is over 170. */
export const tierHeight = (tallest: number): number =>
  Math.min(13, Math.floor(170 / Math.min(Math.max(tallest, 1), MOST_TIERS)));

/** Plays before Most played opens, and before the podium does. */
export const MOST_PLAYED_AT = 5;
export const PODIUM_AT = 10;

/**
 * The day monthsBetween first counts a month since `day`: the same day of the next month.
 * When that month is too short, the first of the one after.
 */
export function monthAfter(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const next = date > last ? Date.UTC(year, month + 1, 1) : Date.UTC(year, month, date);
  return new Date(next).toISOString().slice(0, 10);
}

/** What the log has enough plays for, and the day the dusty shelf opens (null before the first play). */
export function unlocked(plays: readonly ShownPlay[], today: string) {
  const first = plays.at(-1)?.playedOn;
  const dustyOn = first === undefined ? null : monthAfter(first);
  return {
    mostPlayed: plays.length >= MOST_PLAYED_AT,
    podium: plays.length >= PODIUM_AT,
    dusty: dustyOn !== null && dustyOn <= today,
    dustyOn,
  };
}

/** agoWords for Missing the table, which counts in weeks for the first year. */
export const weeksAgo = (day: string, today: string): string =>
  monthsBetween(day, today) < 12 ? `${Math.floor(daysBetween(day, today) / 7)} weeks ago` : agoWords(day, today);

/** A box on the dusty shelf. */
export interface ShelfGame {
  game: Game;
  /** The day it was last played, any game in its box counting; null when never logged. */
  last: string | null;
  /** Whole months since then; null when never logged. */
  months: number | null;
  /** How dusty: 0 gleams (under a month), 1 from one month, 2 from four, 3 from nine, 4 never logged. */
  dust: 0 | 1 | 2 | 3 | 4;
}

function dustOf(months: number | null): ShelfGame['dust'] {
  if (months === null) return 4;
  if (months >= 9) return 3;
  if (months >= 4) return 2;
  return months >= 1 ? 1 : 0;
}

/** The collection as boxes, each with how long since it was played. */
export function shelfGames(collection: readonly Game[], plays: readonly ShownPlay[], today: string): ShelfGame[] {
  return collection.map((game) => {
    const last = plays.find((p) => p.gameId === game.slug)?.playedOn ?? null;
    const months = last === null ? null : monthsBetween(last, today);
    return { game, last, months, dust: dustOf(months) };
  });
}

/** Missing the table: the three games out longest ago, none played in the last two weeks. */
export const missing = (shelf: readonly ShelfGame[], today: string) =>
  sortShelf(shelf, 'dusty')
    .flatMap(({ game, last }) => (last !== null && daysBetween(last, today) >= 14 ? [{ game, last }] : []))
    .slice(0, 3);

export type ShelfSort = 'dusty' | 'fresh' | 'az';

const byName = (a: ShelfGame, b: ShelfGame) => a.game.name.localeCompare(b.game.name, 'en', { numeric: true });

/** Dustiest first (never logged, then the longest ago), just played first, or A to Z. */
export function sortShelf(shelf: readonly ShelfGame[], sort: ShelfSort): ShelfGame[] {
  // A never-logged game counts as last played before every day.
  const older = (a: ShelfGame, b: ShelfGame) => (a.last ?? '').localeCompare(b.last ?? '');
  const order = { dusty: older, fresh: (a: ShelfGame, b: ShelfGame) => older(b, a), az: () => 0 }[sort];
  return [...shelf].sort((a, b) => order(a, b) || byName(a, b));
}

/** The plate under a shelf: how long since its games were played, or its first letters. */
export function plateWords(row: readonly ShelfGame[], sort: ShelfSort): string {
  if (sort === 'az') {
    const [first, last] = [row[0], row[row.length - 1]].map((g) => g.game.name[0].toUpperCase());
    return first === last ? first : `${first} to ${last}`;
  }
  if (row[0].dust === 4) return 'Never logged';
  if (row[0].dust === 0) return 'Played in the last month';
  const months = row.map((g) => g.months!);
  const [low, high] = [Math.min(...months), Math.max(...months)];
  return low === high ? `${countOf(low, 'month')} ago` : `${low} to ${high} months ago`;
}

/** What an open box's card says under its buttons. `first` is the log's first day, if it has one. */
export function dustNote(dust: ShelfGame['dust'], first: string | undefined): string {
  if (dust === 0) return 'No dust on this one. Keep it up.';
  if (dust < 4) return 'The dust settles again when you close this. Log a play and it stays off.';
  if (first === undefined) return 'Nothing is in the log yet. Log a play and the cobwebs stay away.';
  const since = `${MONTHS[Number(first.slice(5, 7)) - 1]} ${first.slice(0, 4)}`;
  return `No play since the log began in ${since}. Log one and the cobwebs stay away.`;
}

/** The line under the bookcase. */
export function shelfSummary(shelf: readonly ShelfGame[]): string {
  const fresh = shelf.filter((g) => g.dust === 0).length;
  const never = shelf.filter((g) => g.dust === 4).length;
  return `${countOf(shelf.length, 'game')}: ${fresh} played in the last month, ${never} never logged. Only you can see this page.`;
}
