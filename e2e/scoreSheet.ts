// Filling in and reading the score sheet (src/components/ScoreTable.tsx), as a person does: tap a
// square, then its keys.
import type { Locator, Page } from '@playwright/test';

export const sheet = (page: Page): Locator => page.getByRole('table', { name: 'Scores by category' });

/** A player's square, by its row's full name. */
export const square = (page: Page, row: string, player = 'Player 1'): Locator =>
  sheet(page).getByRole('button', { name: `, ${row}, ${player}` });

/** The players' totals, across. */
export const totals = (page: Page): Locator => sheet(page).getByTestId('player-total');

// A minus is a missed ticket, or a score below zero (7 Wonders' Military).
const KEY_NAMES: Readonly<Record<string, string | RegExp>> = {
  '+': 'Ticket made',
  '-': /^(Ticket missed|Below zero)$/,
};

/** The players' places, across, once the game is scored. */
export const places = (page: Page): Locator =>
  sheet(page)
    .getByRole('row', { name: /^Place/ })
    .getByRole('cell');

/** Fills a player's square with its keys: digits, "21+8-9" for tickets, or a few-numbers row's one key. */
export async function fill(page: Page, row: string, text: string, player = 'Player 1'): Promise<void> {
  const cell = square(page, row, player);
  // Tapping the open square closes it.
  if ((await cell.getAttribute('aria-pressed')) !== 'true') await cell.click();
  const keys = page.getByRole('group', { name: `${row}, ${player}` });
  const whole = keys.getByRole('button', { name: text, exact: true });
  if (text.length > 1 && (await whole.count())) return whole.click();
  for (const key of text) await keys.getByRole('button', { name: KEY_NAMES[key] ?? key, exact: true }).click();
}

/** Closes the keys and asks for the result. */
export async function showResults(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'See results' }).click();
}
