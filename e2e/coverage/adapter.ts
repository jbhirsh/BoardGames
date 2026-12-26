import { anotherPage, expect, strayed, test } from '../fixtures';
import { prepare, settle, shoot } from '../visual';
import type { Adapter } from './generate.ts';
import type { Page } from '@playwright/test';
import { becomeOwner, HER_PAGES, quiet, visitor } from './owner-fakes.ts';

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

/**
 * Holds the day a bare `new Date()` reads, so her play log's "Today" and years shoot alike on any
 * day. `Date.now` stays real, as timers and animations count with it.
 */
async function holdToday(page: Page): Promise<void> {
  await page.addInitScript((held) => {
    const seen = window as Window & { todayHeld?: true };
    if (seen.todayHeld) return;
    seen.todayHeld = true;
    window.Date = new Proxy(Date, {
      construct: (real, args: unknown[], target) => Reflect.construct(real, args.length ? args : [held], target) as object,
    });
  }, Date.parse('2026-12-21T12:00:00Z'));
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
export const adapter: Adapter<Page> & { test: typeof test; strays?(page: Page): readonly string[] } = {
  test,
  themes: ['dark', 'light'],
  prepare: async (page, theme) => {
    await visitor(page);
    // Before `prepare`, so what it puts in storage is put back after it.
    await blankStorage(page);
    await prepare(page, theme as Parameters<typeof prepare>[1]);
    await holdToday(page);
    await holdTimerClock(page);
  },
  ready,
  another: anotherPage,
  // A screen that strays is replayed for a trace (generate.ts).
  strays: strayed,
  shoot: async (page, name) => shoot(page, name),
  saved,
  owner: {
    paths: HER_PAGES,
    switch: becomeOwner,
    settled: async (page) => {
      await quiet(page);
      await ready(page);
    },
  },
};
