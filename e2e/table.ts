import type { Page } from '@playwright/test';

/**
 * Has a game's table already saved (its rules page asks "how many are
 * playing?" first, and keeps its buttons locked until Save), for the test
 * that is about something else. Kept once: a later change in the page stays
 * through a reload.
 */
export async function saveTable(page: Page, slug: string, players: number, part: string | null = null) {
  await page.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    },
    [`gameroom:version:${slug}`, JSON.stringify({ players, part })],
  );
}
