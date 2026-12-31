import type { Page } from '@playwright/test';
import { GAME_WINDOWS } from '../src/data/castleDrawing';
import { must } from '../shared/must.ts';
import { test, expect, openRuleHelper, stubOperation } from './fixtures';

// The owner's Hogwarts Battle campaign. On a phone: its Rule Helper tab, a saved attempt and the old address. A visitor
// gets nothing. A wide screen shows two columns.
test.use({ viewport: { width: 402, height: 874 } });

const tabs = (page: Page) => page.getByRole('group', { name: 'Rule Helper' });

/** Hogwarts Battle's rules page with its Campaign tab open. */
async function openCampaign(page: Page): Promise<void> {
  await page.goto('/rules/hogwarts-battle');
  await openRuleHelper(page);
  await tabs(page).getByRole('button', { name: 'Campaign' }).click();
}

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

test('winning a game from the Campaign tab moves on to the next', async ({ page }) => {
  const server = await asOwner(page, [GAME_ONE]);
  await openCampaign(page);
  await expect(page.getByText('1 of 7 games won')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Game 3/ })).toContainText('Not tried yet');

  await page.getByRole('button', { name: 'Log Game 2' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log Game 2' });
  await expect(sheet.getByRole('checkbox', { name: 'Detention amnesty' })).toHaveCount(0);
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
  // The result is on screen, with the castle under it.
  await expect(page.getByText('Game 2 won.', { exact: true })).toBeInViewport();
  await expect(page.getByRole('img', { name: /^A castle at night/ })).toBeInViewport();
});

test('a game and its window are picked together, by either one and by keyboard', async ({ page }) => {
  await asOwner(page, [GAME_ONE]);
  await openCampaign(page);
  const ringed = page.getByTestId('castle-ring');
  await expect(ringed).toHaveAttribute('data-window', 'game-2');

  // A row, with the keyboard.
  await page.getByRole('button', { name: /^Game 6/ }).press('Enter');
  await expect(ringed).toHaveAttribute('data-window', 'game-6');

  // A window, by where it is drawn.
  const castle = page.getByRole('img', { name: /^A castle at night/ });
  await castle.scrollIntoViewIfNeeded();
  const box = (await castle.boundingBox())!;
  const scale = box.width / 370;
  const { cx, top } = must(GAME_WINDOWS[6]);
  await page.mouse.click(box.x + cx * scale, box.y + box.height - (384 - top - 14.5) * scale);
  await expect(ringed).toHaveAttribute('data-window', 'game-7');
  await expect(page.getByRole('button', { name: /^Game 7/ })).toHaveAttribute('aria-expanded', 'true');
});

test('the old address opens the Campaign tab, and Back goes where it did', async ({ page }) => {
  await asOwner(page, [GAME_ONE]);
  await page.goto('/');
  await page.goto('/campaign/hogwarts-battle');
  await expect(page).toHaveURL(/\/rules\/hogwarts-battle$/);
  await expect(page.getByText('1 of 7 games won')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 7 games won')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1470, height: 956 } });

  /** Where the castle and the rows sit. */
  async function places(page: Page) {
    const castle = (await page.getByRole('img', { name: /^A castle at night/ }).boundingBox())!;
    const rows = (await page.getByRole('button', { name: /^Game 1/ }).boundingBox())!;
    return { castle, rows };
  }

  test('the castle stands above the rows in the column beside the rulebook', async ({ page }) => {
    await asOwner(page, [GAME_ONE]);
    await openCampaign(page);
    await expect(page.getByText('1 of 7 games won')).toBeVisible();
    await expect
      .poll(async () => {
        const { castle, rows } = await places(page);
        return rows.y - (castle.y + castle.height);
      })
      .toBeGreaterThanOrEqual(0);
  });
});

test.describe('in a dock wide enough', () => {
  test.use({ viewport: { width: 1280, height: 956 } });

  test('the castle stands beside the rows', async ({ page }) => {
    await asOwner(page, [GAME_ONE]);
    await openCampaign(page);
    await expect(page.getByText('1 of 7 games won')).toBeVisible();
    // At half height it is no taller than the dock shows, so the sky is what gets cropped.
    const half = (await page.getByRole('img', { name: /^A castle at night/ }).boundingBox())!;
    expect(half.y + half.height).toBeLessThanOrEqual(956);
    await page.getByRole('button', { name: 'Make the Rule Helper taller' }).click();
    // Taller than its drawing, the castle gets more sky rather than cropped sides.
    await expect(page.getByRole('img', { name: /^A castle at night/ })).toHaveAttribute('viewBox', /^0 -\d+ 370 /);
    const castle = (await page.getByRole('img', { name: /^A castle at night/ }).boundingBox())!;
    const rows = (await page.getByRole('button', { name: /^Game 1/ }).boundingBox())!;
    expect(castle.x + castle.width).toBeLessThan(rows.x);
    // The castle fills the card's height, down past the last row.
    const last = (await page.getByRole('button', { name: 'New campaign' }).boundingBox())!;
    expect(castle.y + castle.height).toBeGreaterThanOrEqual(last.y + last.height - 1);
  });

  test('a picked row’s window is on screen, however long its tries are', async ({ page }) => {
    const lost = Array.from({ length: 20 }, (_, i) => ({ ...GAME_ONE, id: `${GAME_ONE.id.slice(0, -2)}${i + 10}` }));
    await asOwner(
      page,
      lost.map((attempt) => ({ ...attempt, players: [{ name: 'Dana', score: null, won: false }] })),
    );
    await openCampaign(page);
    // Game 1 starts open, as the next to play.
    await page.getByRole('button', { name: /^Game 2/ }).click();
    await page.getByRole('button', { name: /^Game 1/ }).click();
    await expect(page.getByTestId('castle-ring')).toBeInViewport();
    // The castle stays put beside the tries as the page scrolls on.
    const castle = page.getByRole('img', { name: /^A castle at night/ });
    const top = (await castle.boundingBox())!.y;
    await page.mouse.move(900, 850);
    await page.mouse.wheel(0, 700);
    await expect.poll(async () => (await castle.boundingBox())!.y).toBeCloseTo(top, 0);
    await expect(page.getByTestId('castle-ring')).toBeInViewport();
  });
});

test('a new campaign asks first, then darkens the castle and leaves the log alone', async ({ page }) => {
  const server = await asOwner(page, [GAME_ONE]);
  await openCampaign(page);
  await expect(page.getByText('1 of 7 games won')).toBeVisible();

  await page.getByRole('button', { name: 'New campaign' }).click();
  await page.getByRole('dialog', { name: 'Start a new campaign?' }).getByRole('button', { name: 'Start over' }).click();

  await expect(page.getByText('0 of 7 games won')).toBeVisible();
  await expect(page.getByText('A new campaign has started.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log Game 1' })).toBeVisible();
  expect(server()).toEqual([GAME_ONE]);
});

test('a visitor gets the not-found page, no Campaign tab, and asks for no plays', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const body = request.postData();
    if (request.url().endsWith('/api/graphql') && /"(Session|Plays)"/.test(body ?? '')) asked.push(body!);
  });
  await page.goto('/campaign/hogwarts-battle');
  await expect(page.getByRole('heading', { name: 'This box is empty' })).toBeVisible();
  await page.goto('/rules/hogwarts-battle');
  await openRuleHelper(page);
  await expect(tabs(page).getByRole('button', { name: 'How to play' })).toBeVisible();
  await expect(tabs(page).getByRole('button', { name: 'Campaign' })).toHaveCount(0);
  expect(asked).toEqual([]);
});
