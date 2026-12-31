// The hero's row turned to an open game (#888), and the two places it stays put. Motion on: with less
// of it asked for, the row never turns.
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import type { Scenario } from './kit';

const row = (page: Page) => page.getByRole('list', { name: /^(Collection|Wishlist) covers$/ });

async function home(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(path);
  await expect(row(page).getByRole('button').first()).toBeAttached();
}

const more = (page: Page, name: string) => page.getByRole('button', { name: `More about ${name}`, exact: true });

/** Clicked in place: Playwright's own click would scroll to the button, and the row only turns on screen. */
async function tap(page: Page, name: string): Promise<void> {
  await more(page, name).evaluate((el: HTMLElement) => {
    // Focused first, so closing it has somewhere to hand focus back to.
    el.focus({ preventScroll: true });
    el.click();
  });
}

async function openAzul(page: Page): Promise<void> {
  await more(page, 'Azul').click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** Waits for the turn to end, then holds the row where it is. */
async function hold(page: Page): Promise<void> {
  // Two looks a fifth of a second apart that see the same row.
  await page.waitForFunction(
    () => {
      const row = [...document.querySelectorAll<HTMLElement>('.hero-reel [data-anchor]')];
      const now = row.map((item) => item.style.transform).join();
      const state = window as { rowWas?: string };
      const same = state.rowWas === now && now.includes('scale(1.36)');
      state.rowWas = now;
      return same;
    },
    undefined,
    { polling: 200 },
  );
  // A screenshot cancels a looping animation, which would slide the row back.
  await row(page).evaluate((el) => {
    const track = el.parentElement!;
    track.style.transform = getComputedStyle(track).transform;
    track.style.animation = 'none';
  });
}

export const HERO_TURN: Scenario[] = [
  {
    name: 'hero-turned',
    open: async (page) => {
      await home(page, '/');
      await tap(page, 'Azul');
      await hold(page);
    },
  },
  {
    name: 'hero-turned-wish',
    open: async (page) => {
      await home(page, '/?c=want');
      const name = await row(page).getByRole('button').first().getAttribute('title');
      await tap(page, name!);
      await hold(page);
    },
  },
  {
    // The grown cover would be off the screen: the pop-up opens where it would with no row.
    name: 'hero-scrolled-open',
    open: async (page) => {
      await home(page, '/');
      await page.evaluate(() => window.scrollTo({ top: 90, behavior: 'instant' }));
      await openAzul(page);
    },
  },
  {
    // Too short for a pop-up under the row.
    name: 'hero-short-open',
    open: async (page) => {
      await page.setViewportSize({ width: page.viewportSize()!.width, height: 560 });
      await home(page, '/');
      await openAzul(page);
    },
  },
];
