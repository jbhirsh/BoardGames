// The table timer’s and the first-player picker’s states (#422).
import type { Page } from '@playwright/test';
import { TIMER_START, saveNames, type Scenario } from './kit';
import { expect } from '../fixtures';

/** Poetry's timer with the clock stopped before tapping, then exactly N seconds run. */
async function timerAt(page: Page, secondsIn: number | null): Promise<void> {
  await page.clock.install({ time: TIMER_START });
  await page.goto('/timer/poetry-for-neanderthals');
  await expect(page.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeVisible();
  if (secondsIn !== null) {
    await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
    await page.getByRole('button', { name: 'Start' }).click();
    await page.clock.runFor(secondsIn * 1000);
  }
}

/** Opens Who goes first and picks a way from its first dropdown. */
async function pickerWay(page: Page, way?: string, path = '/first/poetry-for-neanderthals'): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('button', { name: /Way to pick/ })).toBeVisible();
  if (way) {
    await page.getByRole('button', { name: /Way to pick/ }).click();
    await page.getByRole('button', { name: way, exact: true }).click();
  }
}

/** The table timer's and the first-player picker's states (#422). */
export const TOOLS: Scenario[] = [
  {
    name: 'timer-running',
    open: async (page) => {
      await timerAt(page, 48);
      await expect(page.getByRole('timer')).toHaveAccessibleName('0:42');
    },
  },
  {
    name: 'timer-time-up',
    open: async (page) => {
      await timerAt(page, 91);
      await expect(page.getByRole('alertdialog', { name: "Time's up" })).toBeVisible();
    },
  },
  {
    name: 'timer-settings',
    open: async (page) => {
      await timerAt(page, null);
      await page.getByRole('button', { name: /Turn length/ }).click();
      await expect(page.getByRole('dialog', { name: 'Timer settings' })).toBeVisible();
    },
  },
  {
    name: 'timer-turn-order',
    open: async (page) => {
      await timerAt(page, null);
      await page.getByRole('button', { name: /Team Glad's turn/ }).click();
      await expect(page.getByRole('dialog', { name: 'Turn order' })).toBeVisible();
    },
  },
  {
    name: 'picker-wheel',
    open: async (page) => {
      await pickerWay(page);
      await expect(page.getByRole('button', { name: 'Spin', exact: true })).toBeVisible();
    },
  },
  {
    name: 'picker-wheel-result',
    open: async (page) => {
      await pickerWay(page);
      await page.getByRole('button', { name: 'Spin' }).click();
      await expect(page.getByRole('status')).toHaveText('Player 1 goes first');
    },
  },
  {
    name: 'picker-wheel-teams',
    open: async (page) => {
      await pickerWay(page, undefined, '/first');
      await page.getByRole('button', { name: /Who: Individual/ }).click();
      await page.getByRole('button', { name: 'Team', exact: true }).click();
      await expect(page.getByRole('button', { name: /2 teams/ })).toBeVisible();
    },
  },
  {
    name: 'picker-way-menu',
    open: async (page) => {
      await pickerWay(page);
      await page.getByRole('button', { name: /Way to pick/ }).click();
      await expect(page.getByRole('button', { name: 'Hot potato' })).toBeVisible();
    },
  },
  {
    name: 'picker-players-menu',
    open: async (page) => {
      await pickerWay(page);
      await page.getByRole('button', { name: /players.*Change/ }).click();
      await expect(page.getByRole('button', { name: 'Add player' })).toBeVisible();
    },
  },
  {
    // Remembered names (#626) under a half-width box: the list keeps 224px, so long names' × stays on screen.
    name: 'picker-players-remembered-names',
    open: async (page) => {
      await saveNames(page, ['Priya', 'Leo', 'Maya', 'Ben', 'Maximiliana Okonkwo-Reed']);
      await pickerWay(page, undefined, '/first');
      await page.getByRole('button', { name: /players.*Change/ }).click();
      await page.getByRole('combobox', { name: 'Player 1 name' }).fill('Sam');
      await page.getByRole('combobox', { name: 'Player 2 name' }).click();
      await expect(page.getByRole('group', { name: 'Recent players' })).toBeVisible();
    },
  },
  { name: 'picker-potato', open: (page) => pickerWay(page, 'Hot potato') },
  { name: 'picker-cards', open: (page) => pickerWay(page, 'Cards') },
  {
    name: 'picker-cards-flipped',
    open: async (page) => {
      await pickerWay(page, 'Cards');
      // Math.random is pinned to 0, so the first card is the 1st: the second turns to Pass it on first.
      await page.getByRole('button', { name: 'Card 2, face down' }).click();
      await page.getByRole('button', { name: 'Card 1, face down' }).click();
      await expect(page.getByRole('status')).toHaveText('Player 2 goes first');
    },
  },
  {
    name: 'picker-fingers',
    open: async (page) => {
      // Clock stopped, so the 3-second hold can't pick a winner mid keyboard walk.
      await page.clock.install({ time: TIMER_START });
      await pickerWay(page, 'Fingers');
      await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
      const pad = page.getByRole('group', { name: 'Touch area' });
      // Spread over the pad by its own size, so no two circles (80px) touch whatever the screen.
      const box = (await pad.boundingBox())!;
      const spots = [
        [0.25, 0.2],
        [0.75, 0.38],
        [0.28, 0.62],
        [0.72, 0.84],
      ] as const;
      for (const [i, [fx, fy]] of spots.entries()) {
        await pad.dispatchEvent('pointerdown', {
          pointerId: i + 1,
          clientX: box.x + box.width * fx,
          clientY: box.y + box.height * fy,
        });
      }
      await expect(page.getByRole('status')).toHaveText('Hold still…');
    },
  },
];
