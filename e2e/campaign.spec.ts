import type { Page } from '@playwright/test';
import { test, expect, stubOperation } from './fixtures';

// The owner's Hogwarts Battle campaign, on a phone: its way in, an attempt saved, and nothing for a visitor.
test.use({ viewport: { width: 402, height: 874 } });

/** An attempt as the server keeps it. */
interface Kept {
  id: string;
  gameId: string;
  part: string;
  playedOn: string;
  createdAt: number;
  chapter: string;
  houseRules: string[];
  players: { name: string; score: number | null; won: boolean }[];
}

/** The owner's browser, with `kept` in her log; an attempt saved joins it. */
async function asOwner(page: Page, kept: Kept[]) {
  let server = kept;
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'Plays', () => ({ plays: server }));
  await stubOperation(page, 'CampaignStart', () => ({ campaignStart: null }));
  // The server's clock, past every attempt kept.
  await stubOperation(page, 'StartCampaign', () => ({ startCampaign: 1000 }));
  await stubOperation(page, 'LogPlay', ({ play }) => {
    const saved = play as Kept;
    server = [{ ...saved, createdAt: server.length + 1 }, ...server];
    return { logPlay: { id: saved.id } };
  });
  return () => server;
}

const GAME_ONE: Kept = {
  id: '00000000-0000-4000-8000-000000000001',
  gameId: 'hogwarts-battle',
  part: '',
  playedOn: '2026-01-02',
  createdAt: 1,
  chapter: 'game-1',
  houseRules: ['Stack duplicates'],
  players: [
    { name: 'Dana', score: null, won: true },
    { name: 'Sam', score: null, won: true },
  ],
};

test('winning a game from the rules page’s campaign moves on to the next', async ({ page }) => {
  const server = await asOwner(page, [GAME_ONE]);
  await page.goto('/rules/hogwarts-battle');
  await page.getByRole('link', { name: 'Our Hogwarts Battle Campaign' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Our Hogwarts Battle Campaign' })).toBeVisible();
  await expect(page.getByText('1 of 7 games won')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Game 3/ })).toContainText('Not tried yet');

  await page.getByRole('button', { name: 'Log Game 2' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log Game 2' });
  await expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toBeDisabled();
  await sheet.getByText('Won', { exact: true }).click();
  // A Monster Box can be added to any game, and its house rule with it.
  await sheet.getByRole('group', { name: 'Add a Monster Box' }).getByText('2', { exact: true }).click();
  await sheet.getByRole('checkbox', { name: 'Detention amnesty' }).check();
  await sheet.getByRole('checkbox', { name: 'Epic mode' }).check();
  await sheet.getByRole('button', { name: 'Save Game 2, won' }).click();

  await expect(page.getByText('Game 2 won.', { exact: true })).toBeVisible();
  await expect(page.getByText('2 of 7 games won')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Game 3/ })).toContainText('Up next');
  await expect
    .poll(() => server()[0])
    .toEqual(
      expect.objectContaining({
        gameId: 'hogwarts-battle',
        chapter: 'game-2-monster-2',
        houseRules: ['Stack duplicates', 'Detention amnesty', 'Epic mode'],
        players: GAME_ONE.players,
      }),
    );

  await page.getByRole('link', { name: '← Hogwarts Battle' }).click();
  await expect(page).toHaveURL(/\/rules\/hogwarts-battle$/);
});

test('a new campaign asks first, then darkens the castle and leaves the log alone', async ({ page }) => {
  const server = await asOwner(page, [GAME_ONE]);
  await page.goto('/campaign/hogwarts-battle');
  await expect(page.getByText('1 of 7 games won')).toBeVisible();

  await page.getByRole('button', { name: 'New campaign' }).click();
  await page.getByRole('dialog', { name: 'Start a new campaign?' }).getByRole('button', { name: 'Start over' }).click();

  await expect(page.getByText('0 of 7 games won')).toBeVisible();
  await expect(page.getByText('A new campaign has started.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log Game 1' })).toBeVisible();
  expect(server()).toEqual([GAME_ONE]);
});

test('a visitor gets the not-found page, no link to the campaign, and asks for no plays', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const body = request.postData();
    if (request.url().endsWith('/api/graphql') && /"(Session|Plays)"/.test(body ?? '')) asked.push(body!);
  });
  await page.goto('/campaign/hogwarts-battle');
  await expect(page.getByRole('heading', { name: 'This box is empty' })).toBeVisible();
  await page.goto('/rules/hogwarts-battle');
  await expect(page.getByText('House rules')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Our Hogwarts Battle Campaign' })).toHaveCount(0);
  expect(asked).toEqual([]);
});
