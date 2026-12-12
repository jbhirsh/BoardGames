/** The two helpers the setup cards (setup.ts, setupGames.ts) are written with. */
import type { SetupCard, SetupLine, SetupText } from './setupTypes';

/** One line of a card; see `SetupLine` for what each part is. */
export const line = (id: string, text: SetupText | string, page: number, quote: string, part?: string): SetupLine => ({
  id,
  text: typeof text === 'string' ? [text] : text,
  page,
  quote,
  ...(part === undefined ? {} : { part }),
});

/** The words "Pick a player" in a line, as a link to the game's picker. */
export const PICK = { pick: 'Pick a player' } as const;

/**
 * The step a game whose rulebook names no starter ends with: the table picks
 * someone to go first. It is the game's own step, so it has no rulebook page.
 */
export const PICK_FIRST: SetupLine = { id: 'pick-first', text: [PICK, ' to go first.'] };

/** The card with `PICK_FIRST` last, from two players on (one player goes first by default). */
export function withPickFirst(card: SetupCard): SetupCard {
  return {
    ...card,
    lines: (n, experienced) => [...card.lines(n, experienced), ...(n >= 2 ? [PICK_FIRST] : [])],
  };
}

export const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);
