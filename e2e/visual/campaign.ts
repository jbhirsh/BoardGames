// The Hogwarts Battle campaign, kept in the play log.
import { asOwner, firstPageDrawn, ownerLog, playedOn, type Scenario } from './kit';
import type { Page } from '@playwright/test';
import { expect, stubOperation } from '../fixtures';

/** Attempts at the held day (PLAY_DAY): Games 1 to 3 won. A Monster Box was added to one loss. */
function campaignPlays() {
  const attempt = (chapter: string, ago: number, won: boolean, names: string[], houseRules: string[]) => ({
    chapter,
    houseRules,
    gameId: 'hogwarts-battle',
    part: '',
    playedOn: playedOn(ago),
    players: names.map((name) => ({ name, score: null, won })),
  });
  return [
    attempt('game-1', 9, true, ['Jess', 'Sam'], ['Stack duplicates']),
    attempt('game-2', 9, false, ['Jess', 'Sam'], ['Stack duplicates']),
    attempt('game-2', 8, true, ['Jess', 'Sam', 'Priya'], ['Split by cost', 'Stack duplicates']),
    attempt('game-3-monster-1', 7, false, ['Jess', 'Sam', 'Priya', 'Theo'], ['Split by cost', 'Detention amnesty']),
    attempt('game-3', 6, true, ['Jess', 'Sam', 'Theo'], ['Split by cost', 'Clear the market']),
    attempt('game-4', 1, false, ['Jess', 'Sam', 'Priya'], []),
    attempt('game-4', 0, false, ['Jess', 'Sam', 'Priya'], ['Split by cost', 'Dismiss for half']),
  ]
    .map((play, i) => ({ ...play, id: `00000000-0000-4000-8000-00000000001${i}`, createdAt: 100 + i }))
    .reverse();
}

/** The owner's campaign page, its attempts answered by `plays`, the clock held at PLAY_DAY. */
async function ownerCampaign(page: Page, plays: unknown[] = campaignPlays()): Promise<void> {
  await stubOperation(page, 'CampaignStart', () => ({ campaignStart: null }));
  await ownerLog(page, plays, '/campaign/hogwarts-battle', 'Our Hogwarts Battle Campaign');
  await expect(page.getByRole('region', { name: 'Campaign map' })).toBeVisible();
}

/** The owner's Hogwarts Battle campaign: its page part way and unstarted, its foot, and its sheet. */
export const CAMPAIGN: Scenario[] = [
  { name: 'campaign-page', open: (page) => ownerCampaign(page) },
  { name: 'campaign-empty', open: (page) => ownerCampaign(page, []) },
  {
    name: 'campaign-foot',
    open: async (page) => {
      await ownerCampaign(page);
      await page.getByRole('button', { name: /^Game 3/ }).click();
      await page.getByRole('button', { name: 'New campaign' }).scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: /^Game 7/ })).toBeInViewport();
    },
  },
  {
    name: 'campaign-sheet',
    open: async (page) => {
      await ownerCampaign(page);
      await page.getByRole('button', { name: 'Log Game 4' }).click();
      const sheet = page.getByRole('dialog', { name: 'Log Game 4' });
      await sheet.getByText('Won', { exact: true }).click();
      await expect(sheet.getByRole('button', { name: 'Save Game 4, won' })).toBeEnabled();
    },
  },
  {
    name: 'campaign-link',
    open: async (page) => {
      await asOwner(page);
      await page.goto('/rules/hogwarts-battle');
      await firstPageDrawn(page);
      await expect(page.getByRole('link', { name: 'Our Hogwarts Battle Campaign' })).toBeVisible();
    },
  },
];
