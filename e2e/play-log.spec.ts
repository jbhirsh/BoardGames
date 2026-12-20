import type { Page } from '@playwright/test';
import { test, expect, stubOperation } from './fixtures';

// The owner's play log (#627): a pad saving its result the moment its win
// shows, Undo, and a play saved offline sent once the phone is back. On a
// phone, as it's played at the table.
test.use({ viewport: { width: 402, height: 874 } });

/** The owner's browser: it was signed in before (useAuth's flag), and the session still says so. */
async function asOwner(page: Page) {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
}

/** Love Letter for two, Start pressed: six tokens win. */
async function loveLetter(page: Page) {
  await page.goto('/score/love-letter');
  await page.getByLabel('Player 1 name').fill('Dana');
  await page.getByLabel('Player 2 name').fill('Sam');
  await page.getByRole('button', { name: 'Start' }).click();
}

test('a pad saves its result as the win shows, then the line fades; Undo takes it off the log', async ({ page }) => {
  await asOwner(page);
  const logged: unknown[] = [];
  const deleted: unknown[] = [];
  await stubOperation(page, 'LogPlay', ({ play }) => {
    logged.push(play);
    return { logPlay: { id: (play as { id: string }).id } };
  });
  await stubOperation(page, 'DeletePlay', ({ id }) => {
    deleted.push(id);
    return { deletePlay: true };
  });
  await loveLetter(page);
  await page.getByRole('button', { name: 'Set Sam to 1 token' }).click();
  await page.getByRole('button', { name: 'Set Dana to 6 tokens' }).click();
  await expect(page.getByRole('status').getByText('Saved to the log')).toBeVisible();
  expect(logged).toEqual([
    expect.objectContaining({
      gameId: 'love-letter',
      part: '',
      players: [
        { name: 'Dana', score: 6, won: true },
        { name: 'Sam', score: 1, won: false },
      ],
    }),
  ]);
  // It goes by itself after a few seconds.
  await expect(page.getByText('Saved to the log')).toHaveCount(0);

  // A new game's result, taken back with Undo.
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Set Sam to 6 tokens' }).click();
  await page.getByRole('status').getByRole('button', { name: 'Undo saving to the log' }).click();
  await expect(page.getByText('Taken off the log')).toBeVisible();
  expect(logged).toHaveLength(2);
  expect(deleted).toEqual([(logged[1] as { id: string }).id]);
});

test('a play saved offline waits on the phone, and is sent once it is back online', async ({ page, context }) => {
  await asOwner(page);
  const logged: unknown[] = [];
  await stubOperation(page, 'LogPlay', ({ play }) => {
    logged.push(play);
    return { logPlay: { id: (play as { id: string }).id } };
  });
  // A route still answers while the context is offline, so the save is cut off here as the network would.
  let offline = false;
  await page.route(
    (url) => url.pathname === '/api/graphql',
    (route) =>
      offline && (route.request().postDataJSON() as { operationName?: string } | null)?.operationName === 'LogPlay'
        ? route.abort('internetdisconnected')
        : route.fallback(),
  );
  await loveLetter(page);
  offline = true;
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Set Dana to 6 tokens' }).click();
  await expect(page.getByText('Saved on this phone, sends when online')).toBeVisible();
  expect(logged).toEqual([]);
  offline = false;
  await context.setOffline(false);
  await expect(page.getByText('Saved to the log')).toBeVisible();
  expect(logged).toHaveLength(1);
});

test("a visitor's pad saves nothing and never asks who is signed in", async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const body = request.postData();
    if (request.url().endsWith('/api/graphql') && body?.includes('"Session"')) asked.push('Session');
  });
  await loveLetter(page);
  await page.getByRole('button', { name: 'Set Dana to 6 tokens' }).click();
  await expect(page.getByRole('status')).toContainText('Dana wins.');
  await expect(page.getByText('Saved to the log')).toHaveCount(0);
  expect(asked).toEqual([]);
});
