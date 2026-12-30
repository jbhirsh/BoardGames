import type { FilterState } from '../data/types';
import { DUR_LABELS, playersLabel } from '../data/keywords';
import { tableOf } from './filterGames';
import { timeLabel } from './timeLabel';
import { SPOTS } from './wheel';

/** Pick for us's words for its ways, its filters and its pool. Pure. */

/** The ways to pick, by their names. */
export const WAYS = { light: 'Spotlight', slot: 'Slot machine', cards: 'Fortune cards' } as const;
export type Way = keyof typeof WAYS;

/** The players and time asked for ("4 players, up to 30 min"), or '' for neither. */
function askedFor(state: FilterState): string {
  const { players, exactMins, duration } = tableOf(state);
  const time = exactMins ? timeLabel(0, exactMins) : duration === 'all' ? '' : DUR_LABELS[duration].toLowerCase();
  return [players > 0 ? playersLabel(players) : '', time].filter(Boolean).join(', ');
}

/** Why this pick: the players and time it fits, and how many it was drawn from. */
export function whyLine(state: FilterState, games: number): string {
  const asked = askedFor(state);
  const of = games === 1 ? 'the only match' : `one of ${games} games`;
  return asked ? `Fits ${asked}, ${of}` : of.charAt(0).toUpperCase() + of.slice(1);
}

/** What was dealt, and from how many games. */
export function dealtLine(state: FilterState, dealt: number, games: number): string {
  const asked = askedFor(state);
  const from = `${dealt} dealt from ${games} ${games === 1 ? 'game' : 'games'}`;
  return asked ? `${from} that ${games === 1 ? 'fits' : 'fit'} ${asked}` : from;
}

/** What a spin picks from. */
export function spinLine(state: FilterState, games: number): string {
  const asked = askedFor(state);
  const n = `${games} ${games === 1 ? 'game' : 'games'}`;
  return asked ? `${n} ${games === 1 ? 'fits' : 'fit'} ${asked}` : `${n} to pick from`;
}

/** Under a spin: what it picks from, or once some have been offered, how many of those are left. */
export function spinningLine(way: 'light' | 'slot', state: FilterState, left: number, games: number): string {
  if (way === 'light' && left > SPOTS) return `${SPOTS} of ${games} games, picked at random`;
  return left < games ? `${left} of ${games} games left` : spinLine(state, games);
}
