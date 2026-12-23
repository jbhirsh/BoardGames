// Steps that several GIF scenarios (scripts/gif-scenarios/) make the same way.
import type { Page } from '@playwright/test';
import { clickInShot } from './gif-shots.ts';
import type { Locator } from '@playwright/test';
import type { Gif } from './gif-types.ts';

/** On who goes first's page: tap "Way to pick", then one of its ways, with a beat after each for the shot. */
export async function pickWay(page: Page, gif: Gif, way: string) {
  await page.waitForTimeout(800);
  await clickInShot(page, gif, page.getByRole('button', { name: /Way to pick/ }));
  await page.waitForTimeout(800);
  await clickInShot(page, gif, page.getByRole('button', { name: way }));
}

/** The pencil on a game's card, which is what the edit sheet's scenarios wait for first. */
export async function waitForEditButton(page: Page, game: string) {
  await page.getByRole('button', { name: `Edit ${game}` }).waitFor();
}

/** A scenario's `ready`: the game's pencil is on the page. */
export function editButtonReady(game: string) {
  return (page: Page) => waitForEditButton(page, game);
}

/** Opens a game's edit sheet from its pencil, `pause` ms after the step before, and returns the sheet. */
export async function openEditSheet(page: Page, gif: Gif, game: string, pause = 800): Promise<Locator> {
  await page.waitForTimeout(pause);
  await clickInShot(page, gif, page.getByRole('button', { name: `Edit ${game}` }));
  const sheet = page.getByRole('dialog', { name: `Edit ${game}` });
  await sheet.waitFor();
  return sheet;
}

/** The home page's cards view: switches to it, waits for the first card (by its class), and returns it. */
export async function showCardsView(page: Page, gif: Gif, cardClass: string): Promise<Locator> {
  await page.waitForTimeout(1200);
  await gif.click(page, page.getByRole('button', { name: 'Show as cards' }));
  const card = page.locator(cardClass).first();
  await card.waitFor();
  await page.waitForTimeout(1500);
  return card;
}
