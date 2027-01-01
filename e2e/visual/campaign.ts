// The Hogwarts Battle campaign, kept in the play log.
import { asOwner, playedOn, PLAY_DAY, type Scenario } from './kit';
import type { Page } from '@playwright/test';
import { expect, openRuleHelper, stubOperation } from '../fixtures';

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

/** The owner's Campaign tab, its attempts answered by `plays`, the clock held at PLAY_DAY, the card at the top. */
async function ownerCampaign(page: Page, plays: unknown[] = campaignPlays()): Promise<void> {
  await asOwner(page);
  await stubOperation(page, 'Plays', () => ({ plays }));
  await stubOperation(page, 'CampaignStart', () => ({ campaignStart: null }));
  await page.clock.install({ time: PLAY_DAY });
  // Its own address, which opens the tab.
  await page.goto('/campaign/hogwarts-battle');
  await expect(page.getByRole('region', { name: 'Campaign map' })).toBeVisible();
}

/** The Rule Helper's castle picker at Game 4. Its visitors' pictures are in the database, so none are drawn. */
async function castlePicker(page: Page): Promise<void> {
  await asOwner(page);
  await stubOperation(page, 'Plays', () => ({ plays: campaignPlays() }));
  await stubOperation(page, 'CampaignStart', () => ({ campaignStart: null }));
  await stubOperation(page, 'CampaignPictures', () => ({ campaignPictures: [] }));
  await page.clock.install({ time: PLAY_DAY });
  await page.goto('/rules/hogwarts-battle/game-4');
  await openRuleHelper(page);
  await page.getByRole('button', { name: /^Game 4 with/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Hogwarts Campaign' });
  await expect(sheet.getByRole('button', { name: 'Ron' })).toBeVisible();
  // The Heroes' faces come from a script of their own.
  await page.waitForFunction(() => 'gameRoomHeroes' in window);
  await page.mouse.move(0, 0);
}

/** The owner's Hogwarts Battle campaign: the tab part way and unstarted, its foot, its sheet and its picker. */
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
  { name: 'campaign-picker', open: castlePicker },
];
