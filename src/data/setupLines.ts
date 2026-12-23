/** What the page asks of a setup card: the step a card with no named starter ends with, and which count it shows. */
import type { SetupCard, SetupLine } from './setupTypes';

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

/**
 * Whether the player count changes the card's steps: a card whose lines are
 * the same at every count (and have no New players / Experienced choice to
 * show) has no count to ask for, so its page shows the steps and no picker.
 */
export function countMatters(card: SetupCard): boolean {
  const at = (n: number) => JSON.stringify(card.lines(n, false));
  const first = at(card.counts[0]!);
  return card.counts.some((n) => at(n) !== first);
}

/** The count to show: the one asked for, where the card covers it, else none. */
export function supportedCount(card: SetupCard, players: number): number | null {
  return card.counts.includes(players) ? players : null;
}
