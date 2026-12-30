// Pick for us's states: the sheet of three ways, each way, and what each ends on.
import type { Page } from '@playwright/test';
import { expect, stubOperation } from '../fixtures';
import { TIMER_START, PLAY_DAY, loggedPlays, asOwner, type Scenario } from './kit';

/** Pick for us, its sheet of the three ways. */
async function openPickSheet(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.getByRole('button', { name: 'Pick for us' }).click();
  await expect(page.getByRole('dialog', { name: 'Pick for us' })).toBeVisible();
}

/** Picked from the sheet: fortune cards, by default, or a way that spins. */
async function pickWay(page: Page, way: 'Spotlight' | 'Slot machine' | 'Fortune cards'): Promise<void> {
  await page.getByRole('button', { name: way }).click();
}

/** Pick for us, its cards dealt. */
async function openDraw(page: Page, path: string): Promise<void> {
  await openPickSheet(page, path);
  await pickWay(page, 'Fortune cards');
  await expect(page.getByRole('dialog', { name: 'Fortune cards' })).toBeVisible();
}

/** The spotlight part-way round, the clock stopped before it starts. */
async function openSpotlight(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: TIMER_START });
  // The spins' code loads as the sheet opens, and the spin must start as it is tapped.
  const spins = page.waitForResponse(/\/SpinStage-.*\.js$/);
  await openPickSheet(page, '/');
  await (await spins).finished();
  await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
  await pickWay(page, 'Spotlight');
  // Math.random is 0: a spin of 8 seconds.
  await page.clock.runFor(3000);
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
}

/** The sheet for the owner, with her switch, on PLAY_DAY. */
async function openOwnerSheet(page: Page, path: string): Promise<void> {
  await asOwner(page);
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await stubOperation(page, 'LastPlays', () => ({
    plays: loggedPlays().map(({ id, gameId, part, playedOn }) => ({ id, gameId, part, playedOn })),
  }));
  await page.clock.setFixedTime(PLAY_DAY);
  await openPickSheet(page, path);
  await expect(page.getByRole('switch')).toBeChecked();
}

export const PICK_FOR_US: Scenario[] = [
  { name: 'random-pick-sheet', open: (page) => openPickSheet(page, '/?p=4&d=30') },
  { name: 'random-pick-spotlight', open: openSpotlight },
  {
    // Resting: with less motion asked for, it gives no nudge.
    name: 'random-pick-slot',
    open: async (page) => {
      await openPickSheet(page, '/');
      await pickWay(page, 'Slot machine');
      await expect(page.getByRole('button', { name: 'Spin' })).toBeVisible();
    },
  },
  {
    // A spin's result: with less motion asked for, it is there at once.
    name: 'random-pick-spun',
    open: async (page) => {
      await openPickSheet(page, '/');
      await pickWay(page, 'Spotlight');
      await expect(page.getByRole('button', { name: 'Spin again' })).toBeVisible();
    },
  },
  { name: 'random-pick-dealt', open: (page) => openDraw(page, '/?p=4&d=30') },
  {
    name: 'random-pick',
    open: async (page) => {
      await openDraw(page, '/');
      await page.getByRole('button', { name: 'Flip card 1 of 5' }).click();
      await expect(page.getByRole('dialog', { name: /^Tonight, play/ })).toBeVisible();
    },
  },
  { name: 'random-pick-owner-sheet', open: (page) => openOwnerSheet(page, '/?p=4&d=30') },
  {
    name: 'random-pick-owner',
    open: async (page) => {
      await openOwnerSheet(page, '/?q=Azul');
      await pickWay(page, 'Fortune cards');
      await page.getByRole('button', { name: 'Flip card 1 of 1' }).click();
      await expect(page.getByText('Last played 6 days ago')).toBeVisible();
    },
  },
];
