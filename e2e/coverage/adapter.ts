import { expect, test } from '../fixtures';
import { prepare, settle, shoot } from '../visual';
import type { Adapter } from './generate.ts';
import type { Page } from '@playwright/test';

/** Links are complete only once games load (`aria-busy`), so wait before reading. */
async function ready(page: Page): Promise<void> {
  await settle(page);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/**
 * Freezes `Date.now` on the timer page only, so countdowns shoot alike. Elsewhere "Pick for us"
 * would never settle.
 */
async function holdTimerClock(page: Page): Promise<void> {
  await page.addInitScript((held) => {
    // Every load adds this script again: wrap once in each document.
    const seen = window as Window & { timerClockHeld?: true };
    if (seen.timerClockHeld) return;
    seen.timerClockHeld = true;
    const now = Date.now.bind(Date);
    Date.now = () => (location.pathname.startsWith('/timer') ? held : now());
  }, Date.parse('2026-12-21T20:00:00Z'));
}

/** What a phone that has been used keeps: the names it remembers (#626, src/client/playerNames.ts's key). */
const saved = { 'gameroom:player-names': JSON.stringify(['Priya', 'Leo', 'Maya', 'Ben', 'Maximiliana Okonkwo-Reed']) };

/**
 * A blank device for every load: leftover state (a timer on "Time's up") made shots flaky.
 * `saved` keys and the seeded visitor id stay.
 */
async function blankStorage(page: Page): Promise<void> {
  await page.addInitScript((kept) => {
    for (const key of Object.keys(localStorage)) if (!kept.includes(key)) localStorage.removeItem(key);
    sessionStorage.clear();
  }, [...Object.keys(saved), 'wishlist:anonId']);
}

/**
 * What coverage.spec.ts's generated shots need: this app's test, themes and helpers. Also a
 * used phone's remembered names (#626), so name lists open.
 */
export const adapter: Adapter<Page> & { test: typeof test } = {
  test,
  themes: ['dark', 'light'],
  prepare: async (page, theme) => {
    // First, so what `prepare` puts in storage is put back after it.
    await blankStorage(page);
    await prepare(page, theme as Parameters<typeof prepare>[1]);
    await holdTimerClock(page);
  },
  ready,
  // Every game's page, not a sample of each route (the owner's choice).
  everyPage: true,
  shoot: async (page, name) => shoot(page, name),
  saved,
};
