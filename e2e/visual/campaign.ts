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

/** The owner's Rule Helper at Game 4, her attempts answered and the clock held at PLAY_DAY. */
async function ownerGame(page: Page): Promise<void> {
  await asOwner(page);
  await stubOperation(page, 'Plays', () => ({ plays: campaignPlays() }));
  await stubOperation(page, 'CampaignStart', () => ({ campaignStart: null }));
  await stubOperation(page, 'CampaignPictures', () => ({ campaignPictures: [] }));
  await page.clock.install({ time: PLAY_DAY });
  await page.goto('/rules/hogwarts-battle/game-4');
  await openRuleHelper(page);
}

/** Game end, which logs a result and starts the campaign over. */
async function gameEnd(page: Page): Promise<void> {
  await ownerGame(page);
  await page.getByRole('group', { name: 'Rule Helper' }).getByRole('button', { name: 'Game end' }).click();
  await expect(page.getByRole('button', { name: 'New campaign' })).toBeVisible();
}

/** The Rule Helper's castle picker at Game 4. Its visitors' pictures are in the database, so none are drawn. */
async function castlePicker(page: Page): Promise<void> {
  await ownerGame(page);
  await page.getByRole('button', { name: /^Game 4 with/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Hogwarts Campaign' });
  await expect(sheet.getByRole('button', { name: 'Ron' })).toBeVisible();
  // The Heroes' faces come from a script of their own.
  await page.waitForFunction(() => 'gameRoomHeroes' in window);
  await page.mouse.move(0, 0);
}

/** Dungeon Crawler Carl before anyone is tapped: the dungeon's choices on the page, with no pictures to draw it. */
async function dungeonFirst(page: Page): Promise<void> {
  await stubOperation(page, 'CampaignPictures', () => ({ campaignPictures: [] }));
  await page.goto('/rules/dungeon-crawler-carl-unstoppable');
  await openRuleHelper(page);
  await expect(page.getByRole('group', { name: 'Who’s playing' })).toBeVisible();
  await page.mouse.move(0, 0);
}

/** The campaign pickers, and the owner's Hogwarts Battle campaign at Game end. */
export const CAMPAIGN: Scenario[] = [
  { name: 'campaign-end', open: gameEnd },
  {
    name: 'campaign-sheet',
    open: async (page) => {
      await gameEnd(page);
      await page.getByRole('button', { name: 'Log the result' }).click();
      const sheet = page.getByRole('dialog', { name: 'Log Game 4' });
      await sheet.getByText('Won', { exact: true }).click();
      await expect(sheet.getByRole('button', { name: 'Save Game 4, won' })).toBeEnabled();
    },
  },
  { name: 'campaign-picker', open: castlePicker },
  { name: 'campaign-dungeon', open: dungeonFirst },
];
