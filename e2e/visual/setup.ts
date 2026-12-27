// The setup card (#424).
import type { Page } from '@playwright/test';
import { openSetup, expect } from '../fixtures';
import { firstPageDrawn, type Scenario } from './kit';

/** Dominion's setup card, then Choose cards with ten picked (on Intrigue, both sets'). */
async function openKingdom(page: Page, { short = false, intrigue = false } = {}): Promise<void> {
  await page.goto(intrigue ? '/rules/dominion/intrigue?p=3' : '/rules/dominion?p=3');
  await openSetup(page);
  // Intrigue's own card has no new-player switch.
  if (!intrigue) await page.getByRole('button', { name: 'Experienced' }).click();
  await page.getByRole('button', { name: /^Choose Kingdom cards/ }).click();
  const panel = page.getByRole('dialog', { name: 'Kingdom cards' });
  await expect(panel).toBeVisible();
  if (short) {
    await panel.getByRole('button', { name: 'View' }).click();
    await panel.getByRole('menuitemradio', { name: 'Icons', exact: true }).click();
  }
  const base = [
    'Cellar',
    'Militia',
    'Market',
    'Gardens',
    'Moat',
    'Witch',
    'Bandit',
    'Mine',
    'Village Costs 3 coins',
    'Smithy',
  ];
  const both = [
    'Cellar',
    'Militia',
    'Market',
    'Gardens',
    'Mill',
    'Nobles',
    'Bandit',
    'Duke',
    'Village Costs 3 coins',
    'Smithy',
  ];
  for (const name of intrigue ? both : base) await panel.getByRole('button', { name, exact: false }).click();
}

/** A game's setup card (#424): Catan at five (the longest), and every line ticked. */
export const SETUP: Scenario[] = [
  {
    name: 'rules-setup-dominion',
    open: async (page) => {
      await page.goto('/rules/dominion?p=3');
      await openSetup(page);
      await expect(page.getByRole('region', { name: 'Setup for Dominion' })).toBeVisible();
      await firstPageDrawn(page);
    },
  },
  { name: 'rules-setup-dominion-kingdom', open: (page) => openKingdom(page) },
  { name: 'rules-setup-dominion-kingdom-short', open: (page) => openKingdom(page, { short: true }) },
  { name: 'rules-setup-dominion-intrigue-kingdom', open: (page) => openKingdom(page, { intrigue: true }) },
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
