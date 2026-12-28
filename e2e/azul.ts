// A game of Azul in play, saved before its score page opens (src/utils/azulWall.ts has the format).
import type { Locator, Page } from '@playwright/test';

/** Each player's five rounds: the column of each row's tile, top down, then the floor spaces filled. */
const GAME: readonly (readonly [name: string, ...rounds: string[]])[] = [
  ['Ana', '1,2,-,-,-|1', '2,1,2,-,-|0', '0,-,1,2,-|2', '3,3,-,1,2|0', '4,4,3,-,-|1'],
  ['Ben', '0,0,-,-,-|0', '1,-,0,-,-|3', '-,1,1,0,-|1', '2,2,-,1,0|0', '-,3,2,2,-|2'],
  ['Cy', '4,-,4,-,-|2', '3,4,-,-,-|0', '-,3,3,4,-|1', '2,-,2,-,4|4', '1,2,-,3,-|0'],
];

/** The rounds everyone has finished, and then the tiles Ana has tapped for the next, with `tapped`. */
export async function saveAzul(page: Page, rounds: number, { tapped = false } = {}): Promise<void> {
  const players = GAME.map(([name, ...all], id) => ({
    id,
    name,
    values: Object.fromEntries([
      ...all.slice(0, rounds).map((round, r) => [`round${r + 1}`, `${round}!`]),
      ...(tapped && id === 0 ? [[`round${rounds + 1}`, all[rounds]]] : []),
    ]) as Record<string, string>,
  }));
  await page.addInitScript(
    (saved) => {
      if (localStorage.getItem('gameroom:score:pad:azul') === null)
        localStorage.setItem('gameroom:score:pad:azul', saved);
    },
    JSON.stringify({ players, started: true }),
  );
}

/** A space of the open wall, by its row and column from 1. */
export const wallSpace = (page: Page, row: number, col: number): Locator =>
  page.getByTestId('score-keys').getByRole('button', { name: `, row ${row}, column ${col}` });
