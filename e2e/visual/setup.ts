// The setup card (#424).
import type { Page, Locator } from '@playwright/test';
import { saveKingdom, TIMER_START, firstPageDrawn, type Scenario } from './kit';
import { openSetup, expect } from '../fixtures';

const KINGDOM = ['Cellar', 'Militia', 'Market', 'Gardens', 'Moat', 'Witch', 'Bandit', 'Mine', 'Village', 'Smithy'];

const INTRIGUE_KINGDOM = [...KINGDOM.filter((n) => !['Moat', 'Witch', 'Mine'].includes(n)), 'Mill', 'Nobles', 'Duke'];

/** Dominion's setup card, then Choose Kingdom cards with ten in the hand (on Intrigue, both sets'). */
async function openKingdom(page: Page, { intrigue = false, picked = true } = {}): Promise<Locator> {
  await saveKingdom(page, picked ? (intrigue ? INTRIGUE_KINGDOM : KINGDOM) : []);
  await page.goto(intrigue ? '/rules/dominion/intrigue?p=3' : '/rules/dominion?p=3');
  await openSetup(page);
  // Intrigue's own card has no new-player switch.
  if (!intrigue) await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  // A card says its cost until its picture is in.
  await expect(panel.getByText(/^Costs \d$/)).toHaveCount(0);
  // Off where the tap was, so no card of the hand stands up under a resting pointer.
  await page.mouse.move(0, 0);
  return panel;
}

/** A game's setup card (#424): Catan at five (the longest), and every line ticked. */
export const SETUP: Scenario[] = [
  { name: 'rules-setup-dominion-kingdom', open: async (page) => void (await openKingdom(page)) },
  {
    // New players' pop-up, filled with the first game's ten.
    name: 'rules-setup-dominion-kingdom-recommended',
    open: async (page) => {
      await page.goto('/rules/dominion?p=3');
      await openSetup(page);
      await page.getByRole('button', { name: 'Use these cards' }).click();
      const panel = page.getByRole('dialog', { name: 'Recommended Kingdom cards' });
      await expect(panel.getByText(/^Costs \d$/)).toHaveCount(0);
      // As openKingdom does: off where the tap was, so no card of the hand stands up.
      await page.mouse.move(0, 0);
    },
  },
  // Nothing chosen yet, so no hand.
  {
    name: 'rules-setup-dominion-kingdom-empty',
    open: async (page) => void (await openKingdom(page, { picked: false })),
  },
  {
    name: 'rules-setup-dominion-intrigue-kingdom',
    open: async (page) => void (await openKingdom(page, { intrigue: true })),
  },
  {
    // An 11th card is refused, and the hand is in the list's order: by cost.
    name: 'rules-setup-dominion-kingdom-full',
    open: async (page) => {
      const panel = await openKingdom(page);
      await panel.getByRole('button', { name: 'Sort' }).click();
      await panel.getByRole('menuitemradio', { name: 'Cost, low to high' }).click();
      // The word goes after 4 s, so time stops first.
      await page.clock.install({ time: TIMER_START });
      await page.clock.pauseAt(new Date(TIMER_START.getTime() + 60_000));
      await panel.getByRole('button', { name: /^Chapel/ }).click();
      await expect(panel.getByRole('alert')).toBeVisible();
    },
  },
  {
    // A card from the hand up close.
    name: 'rules-setup-dominion-kingdom-card',
    open: async (page) => {
      const panel = await openKingdom(page);
      await panel.getByRole('button', { name: 'Look at Witch' }).click();
      await expect(page.getByRole('dialog', { name: 'Witch, costs 5' })).toBeVisible();
    },
  },
  {
    name: 'rules-setup',
    open: async (page) => {
      await page.goto('/rules/catan?p=5');
      await openSetup(page);
      await expect(page.getByRole('region', { name: 'Setup for Catan' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  {
    name: 'rules-setup-experienced',
    open: async (page) => {
      await page.goto('/rules/catan?p=5');
      await openSetup(page);
      await page.getByRole('region', { name: 'Setup for Catan' }).getByRole('button', { name: 'Experienced' }).click();
      await expect(page.getByRole('button', { name: 'Experienced' })).toHaveAttribute('aria-pressed', 'true');
      await firstPageDrawn(page);
    },
  },
];
