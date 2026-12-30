/** A setup card's extras: the pick step for cards without a starter, and the shown count. */
import type { SetupCard, SetupLine } from './setupTypes';
import { must } from '../../shared/must.ts';

/**
 * The step a game whose rulebook names no starter ends with: the table picks
 * someone to go first. It is the game's own step, so it has no rulebook page.
 */
const PICK_FIRST: SetupLine = { id: 'pick-first', text: [{ pick: 'Pick a player' }, ' to go first.'] };

/** The card with `PICK_FIRST` last, from two players on (one player goes first by default). */
export function withPickFirst(card: SetupCard): SetupCard {
  return {
    ...card,
    lines: (n, experienced) => [...card.lines(n, experienced), ...(n >= 2 ? [PICK_FIRST] : [])],
  };
}

/** Whether count changes steps; if not (and no level choice), no picker shows. */
export function countMatters(card: SetupCard): boolean {
  const at = (n: number) => JSON.stringify(card.lines(n, false));
  const first = at(must(card.counts[0]));
  return card.counts.some((n) => at(n) !== first);
}

/** The count to show: the one asked for, where the card covers it, else none. */
export function supportedCount(card: SetupCard, players: number): number | null {
  return card.counts.includes(players) ? players : null;
}
