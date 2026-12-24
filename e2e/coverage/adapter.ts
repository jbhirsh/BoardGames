import { expect, test } from '../fixtures';
import { prepare, settle, shoot } from '../visual';
import type { Adapter } from './generate.ts';
import type { Page } from '@playwright/test';

/**
 * A page's links are only all there once its games have loaded: the page
 * header says so with `aria-busy`, so the crawl reads no link before it ends.
 */
async function ready(page: Page): Promise<void> {
  await settle(page);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/**
 * Holds `Date.now` still on the table timer's page, so a countdown the crawl
 * starts reads its full time however long the shot takes, not 1:00 on one run
 * and 0:59 on the next. Only there: "Pick for us" (RandomPicker) spins until
 * `Date.now` has moved on, and would never settle on a held date.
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
 * Starts every load from a blank device. The crawl loads hundreds of states in one page, so what an
 * earlier one left in storage changed a later one: a timer's turn started minutes before opened on
 * "Time's up", whose flash blocks the page, so its shot failed on that run and not the next. The
 * `saved` keys stay (the crawl puts them in and takes them out itself), and so does the visitor
 * id the `api` fixture seeds.
 */
async function blankStorage(page: Page): Promise<void> {
  await page.addInitScript((kept) => {
    for (const key of Object.keys(localStorage)) if (!kept.includes(key)) localStorage.removeItem(key);
    sessionStorage.clear();
  }, [...Object.keys(saved), 'wishlist:anonId']);
}

/**
 * What the coverage check's generated shots (coverage.spec.ts) need from this
 * app: its own test (which stubs the API), the themes it shoots, its own
 * helpers to prepare, settle and shoot a page, and what a phone that has been
 * used keeps: the names it remembers (#626, src/client/playerNames.ts's key),
 * so the crawl also opens a name box's list of them.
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
