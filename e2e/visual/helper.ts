// The Rule Helper's states that no other area shows: the dock dragged up, a middle width and a rulebook that failed (#886).
import type { Page } from '@playwright/test';
import { openRuleHelper } from '../fixtures';
import { firstPageDrawn, type Scenario } from './kit';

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
];
