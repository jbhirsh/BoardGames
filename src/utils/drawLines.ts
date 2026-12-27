import type { FilterState } from '../data/types';
import { DUR_LABELS, playersLabel } from '../data/keywords';
import { tableOf } from './filterGames';
import { timeLabel } from './timeLabel';

/** The fortune draw's words for its filters and its pool. Pure. */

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
  return asked ? `Fits ${asked}, ${of}` : of[0].toUpperCase() + of.slice(1);
}

/** What was dealt, and from how many games. */
export function dealtLine(state: FilterState, dealt: number, games: number): string {
  const asked = askedFor(state);
  if (games === 0) return `No games fit ${asked || 'your filters'}`;
  const from = `${dealt} dealt from ${games} ${games === 1 ? 'game' : 'games'}`;
  return asked ? `${from} that ${games === 1 ? 'fits' : 'fit'} ${asked}` : from;
}
