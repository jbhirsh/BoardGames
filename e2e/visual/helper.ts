// Rule Helper states no other area shows (#886).
// The dock dragged up, a middle width and a failed rulebook.
import type { Page } from '@playwright/test';
import { expect, openGameEnd, openRuleHelper, openSetup, stubOperation } from '../fixtures';
import { QUEST, SETUP, withCards } from '../cards';
import { firstPageDrawn, TIMER_START, type Scenario } from './kit';

/** Hogwarts Battle's How to play, open over its rulebook. */
async function openHogwarts(page: Page): Promise<void> {
  await page.goto('/rules/hogwarts-battle');
  await firstPageDrawn(page);
  await openRuleHelper(page);
  await page
    .getByRole('group', { name: 'Rule Helper' })
    .getByRole('button', { name: 'How to play', exact: true })
    .click();
  await page.mouse.move(0, 0);
}

export const HELPER: Scenario[] = [
  {
    name: 'helper-full',
    only: 'phone',
    open: async (page) => {
      await openHogwarts(page);
      await page.getByRole('button', { name: 'Make the Rule Helper taller' }).click();
      await page.getByRole('button', { name: 'Make the Rule Helper shorter' }).waitFor();
    },
  },
  {
    // A tablet's width, where five tabs have room for "Ask AI".
    name: 'helper-middle-width',
    only: 'phone',
    open: async (page) => {
      await page.setViewportSize({ width: 700, height: 900 });
      await openHogwarts(page);
    },
  },
  {
    name: 'helper-rulebook-failed',
    open: async (page) => {
      await page.route(/\.pdf($|\?)/, (route) => route.abort('failed'));
      await page.goto('/rules/hogwarts-battle');
      await openRuleHelper(page);
      await page.getByRole('group', { name: 'Rule Helper' }).waitFor();
      await page.mouse.move(0, 0);
    },
  },
  {
    // The Timer tab, its countdown in the tab's label (#912).
    name: 'helper-timer',
    open: async (page) => {
      await page.clock.install({ time: TIMER_START });
      await page.goto('/rules/taboo');
      await firstPageDrawn(page);
      await openRuleHelper(page);
      const tabs = page.getByRole('group', { name: 'Rule Helper' });
      await tabs.getByRole('button', { name: 'Timer', exact: true }).click();
      await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      await page.clock.runFor(4000);
      await expect(tabs.getByRole('button', { name: 'Timer, 0:56' })).toBeVisible();
      await page.mouse.move(0, 0);
    },
  },
  {
    // A rule that names a timer, with the small timer open under it (#912).
    name: 'helper-rule-timer',
    open: async (page) => {
      const lines = [{ ...SETUP.lines[0], text: ['Set out the board, then start the 60-second timer.'] }];
      await stubOperation(page, 'Games', () => withCards(['setup', { ...SETUP, turnSeconds: 60, lines }]));
      await page.goto(`/rules/${QUEST}`);
      await firstPageDrawn(page);
      await openSetup(page);
      await page.getByRole('button', { name: '60-second timer' }).click();
      await page.getByRole('timer', { name: 'Time left' }).waitFor();
      await page.mouse.move(0, 0);
    },
  },
  {
    // Pick a player, open under the setup step that asks for it.
    name: 'helper-pick',
    open: async (page) => {
      await page.goto('/rules/taboo');
      await firstPageDrawn(page);
      await openSetup(page);
      await page.getByRole('button', { name: 'Pick a player' }).click();
      await page.getByRole('button', { name: 'Spin' }).waitFor();
      // From the top, so the raised dock covers the rulebook's toolbar rather than half of it.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(0, 0);
    },
  },
  {
    // The calculator open in Game end (#912).
    name: 'helper-calculator',
    open: async (page) => {
      await page.goto('/rules/taboo');
      await firstPageDrawn(page);
      await openGameEnd(page);
      await page.getByRole('button', { name: 'Calculator', exact: true }).click();
      await expect(page.getByRole('textbox', { name: /Team 1/ })).toBeVisible();
      // From the top, so the raised dock covers the rulebook's toolbar rather than half of it.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(0, 0);
    },
  },
];
