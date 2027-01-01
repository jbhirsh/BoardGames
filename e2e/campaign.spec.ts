import type { Page } from '@playwright/test';
import { GAME_WINDOWS } from '../src/data/castleDrawing';
import { must } from '../shared/must.ts';
import { test, expect, openRuleHelper, stubOperation } from './fixtures';

// The owner's Hogwarts Battle campaign, on a phone. A result is logged at Game end, games are picked on the castle, and
// the campaign starts over. Its old address still works. A visitor gets none of it.
test.use({ viewport: { width: 402, height: 874 } });

const tabs = (page: Page) => page.getByRole('group', { name: 'Rule Helper' });

/** Hogwarts Battle's rules page, its Rule Helper open on `tab`. */
async function openHelper(page: Page, tab: string): Promise<void> {
  await page.goto('/rules/hogwarts-battle');
  await openRuleHelper(page);
  await tabs(page).getByRole('button', { name: tab }).click();
}

const capsule = (page: Page, game: number) => page.getByRole('button', { name: new RegExp(`^Game ${game} with`) });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Hogwarts Campaign' });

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
  // Back on the collection, her review queue asks for suggestions.
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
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

test('winning a game at Game end moves on to the next', async ({ page }) => {
  const server = await asOwner(page, [GAME_ONE]);
  await openHelper(page, 'Game end');
  // Game 2 is the next one not won.
  await page.getByRole('button', { name: 'Back to Game 2' }).click();
  await expect(page).toHaveURL(/hogwarts-battle\/game-2$/);

  await page.getByRole('button', { name: 'Log the result' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log Game 2' });
  await expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toHaveCount(0);
  await sheet.getByText('Won', { exact: true }).click();
  // A Monster Box can be added to any game, and its house rule with it.
  await sheet.getByRole('group', { name: 'Add a Monster Box' }).getByText('2', { exact: true }).click();
  await sheet.getByRole('checkbox', { name: 'Detention amnesty' }).check();
  await sheet.getByRole('checkbox', { name: 'Epic mode' }).check();
  await sheet.getByRole('button', { name: 'Save Game 2, won' }).click();

  // With less motion asked for, it goes straight on, with no stamp to watch.
  await expect(page).toHaveURL(/hogwarts-battle\/game-3$/);
  await capsule(page, 3).click();
  await expect(picker(page).getByText('2 of 7 won')).toBeVisible();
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
});

test('any game is picked on the castle, by its window or by keyboard, won or not', async ({ page }) => {
  await asOwner(page, [GAME_ONE]);
  await openHelper(page, 'Setup');
  await capsule(page, 1).click();
  const ringed = page.getByTestId('castle-ring');
  await expect(ringed).toHaveAttribute('data-window', 'game-1');

  // Its key, which shows only to a keyboard.
  await picker(page).getByRole('button', { name: 'Game 6' }).press('Enter');
  await expect(ringed).toHaveAttribute('data-window', 'game-6');
  await expect(page).toHaveURL(/hogwarts-battle\/game-6$/);

  // A window, by where it is drawn.
  const castle = picker(page).getByRole('img', { name: /^A castle at night/ });
  await castle.scrollIntoViewIfNeeded();
  const box = (await castle.boundingBox())!;
  const scale = box.width / 370;
  const { cx, top } = must(GAME_WINDOWS[6]);
  await page.mouse.click(box.x + cx * scale, box.y + box.height - (384 - top - 14.5) * scale);
  await expect(ringed).toHaveAttribute('data-window', 'game-7');
  await expect(page).toHaveURL(/hogwarts-battle\/game-7$/);
});

test('the old address opens the Rule Helper on its picker, and Back goes where it did', async ({ page }) => {
  await asOwner(page, [GAME_ONE]);
  await page.goto('/');
  await page.goto('/campaign/hogwarts-battle');
  await expect(page).toHaveURL(/\/rules\/hogwarts-battle$/);
  await expect(capsule(page, 1)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test('a new campaign asks first, then darkens the castle and leaves the log alone', async ({ page }) => {
  const server = await asOwner(page, [GAME_ONE]);
  await openHelper(page, 'Game end');

  await page.getByRole('button', { name: 'New campaign' }).click();
  await page.getByRole('dialog', { name: 'Start a new campaign?' }).getByRole('button', { name: 'Start over' }).click();

  await expect(page.getByText('A new campaign has started.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New campaign' })).toHaveCount(0);
  await capsule(page, 1).click();
  await expect(picker(page).getByText('0 of 7 won')).toBeVisible();
  expect(server()).toEqual([GAME_ONE]);
});

test('a visitor gets the not-found page, no campaign record, and asks for no plays', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const body = request.postData();
    if (request.url().endsWith('/api/graphql') && /"(Session|Plays)"/.test(body ?? '')) asked.push(body!);
  });
  await page.goto('/campaign/hogwarts-battle');
  await expect(page.getByRole('heading', { name: 'This box is empty' })).toBeVisible();
  await openHelper(page, 'Setup');
  // Game end is the owner's here, as this game's cards have no Scoring Rules in these tests.
  await expect(tabs(page).getByRole('button', { name: 'Game end' })).toHaveCount(0);
  await capsule(page, 1).click();
  await expect(picker(page).getByText(/of 7 won/)).toHaveCount(0);
  expect(asked).toEqual([]);
});
