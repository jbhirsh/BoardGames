/** The two helpers the setup cards (setup.ts, setupGames.ts) are written with. */
import type { SetupLine, SetupText } from './setupTypes';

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

export const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);
