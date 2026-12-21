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

/** Two plays in the log: Azul today, won by Maya, and Catan a week before, won by Leo. */
function plays() {
  const today = new Date();
  const day = (ago: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - ago);
    return d.toLocaleDateString('en-CA');
  };
  return [
    {
      id: '00000000-0000-4000-8000-000000000001',
      gameId: 'azul',
      part: '',
      playedOn: day(0),
      createdAt: 2,
      players: [
        { name: 'Jess', score: 78, won: false },
        { name: 'Maya', score: 81, won: true },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      gameId: 'catan',
      part: '',
      playedOn: day(7),
      createdAt: 1,
      players: [
        { name: 'Sam', score: null, won: false },
        { name: 'Leo', score: null, won: true },
      ],
    },
  ];
}

test("a game's pop-up says when it was last played, and opens the log on its plays", async ({ page }) => {
  await asOwner(page);
  await stubOperation(page, 'LastPlays', () => ({
    lastPlays: [{ gameId: 'azul', playedOn: plays()[0].playedOn, count: 4 }],
  }));
  await stubOperation(page, 'Plays', () => ({ plays: plays() }));
  // The owner's collection asks for the wishlist suggestions waiting on her.
  await stubOperation(page, 'PendingSuggestions', () => ({ pendingSuggestions: [] }));
  await page.goto('/');
  await page.getByRole('button', { name: 'More about Azul' }).first().click();
  await page.getByRole('link', { name: 'Played today · 4 plays' }).click();
  await expect(page).toHaveURL(/\/plays\?game=azul$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Plays' })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveText(['AzulMaya 81, Jess 78Today']);
  await page.getByRole('button', { name: "Showing Azul's plays: show every game's" }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('a play logged from the log page goes to the log, and an edit and a delete after it', async ({ page }) => {
  await asOwner(page);
  const sent: { op: string; vars: unknown }[] = [];
  // The log as the server keeps it: what the page saves, edits and deletes changes what it reads back.
  let server = plays();
  type Sent = (typeof server)[number];
  await stubOperation(page, 'Plays', () => ({ plays: server }));
  await stubOperation(page, 'LogPlay', (vars) => {
    sent.push({ op: 'LogPlay', vars });
    server = [{ ...(vars.play as Sent), createdAt: 3 }, ...server];
    return { logPlay: { id: (vars.play as Sent).id } };
  });
  await stubOperation(page, 'EditPlay', (vars) => {
    sent.push({ op: 'EditPlay', vars });
    const edit = vars.play as Sent;
    server = server.map((p) => (p.id === edit.id ? { ...p, ...edit } : p));
    return { editPlay: { id: edit.id } };
  });
  await stubOperation(page, 'DeletePlay', (vars) => {
    sent.push({ op: 'DeletePlay', vars });
    server = server.filter((p) => p.id !== vars.id);
    return { deletePlay: true };
  });
  await page.goto('/plays');
  await page.getByRole('button', { name: 'Log a play' }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('7 Won');
  await page.getByRole('button', { name: '7 Wonders' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log a play of 7 Wonders' });
  await sheet.getByRole('button', { name: /^Players/ }).click();
  const players = page.getByRole('dialog', { name: 'Players' });
  await players.getByRole('textbox').nth(0).fill('Ana');
  await players.getByRole('textbox').nth(1).fill('Ben');
  await players.getByRole('button', { name: 'Done' }).click();
  await sheet.getByRole('button', { name: /^Winner/ }).click();
  await page.getByRole('checkbox', { name: 'Ben' }).check();
  await page.getByRole('dialog', { name: 'Winner' }).getByRole('button', { name: 'Done' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('listitem').first()).toHaveText(/^7 WondersBen, AnaToday/);
  expect(sent).toEqual([
    {
      op: 'LogPlay',
      vars: {
        play: expect.objectContaining({
          gameId: '7-wonders',
          part: '',
          players: [
            { name: 'Ana', score: null, won: false },
            { name: 'Ben', score: null, won: true },
          ],
        }),
      },
    },
  ]);

  await page.getByRole('button', { name: /^Catan/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit a play of Catan' });
  await edit.getByRole('button', { name: /^Winner/ }).click();
  await page.getByRole('checkbox', { name: 'Sam' }).check();
  await page.getByRole('dialog', { name: 'Winner' }).getByRole('button', { name: 'Done' }).click();
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.map((s) => s.op)).toEqual(['LogPlay', 'EditPlay']);
  await expect(page.getByRole('button', { name: /^Catan/ })).toHaveText(/Sam, Leo/);

  await page.getByRole('button', { name: /^Azul/ }).click();
  await page.getByRole('dialog', { name: 'Edit a play of Azul' }).getByRole('button', { name: 'Delete play' }).click();
  await page.getByRole('dialog', { name: 'Delete this play?' }).getByRole('button', { name: 'Delete play' }).click();
  await expect.poll(() => sent.map((s) => s.op)).toEqual(['LogPlay', 'EditPlay', 'DeletePlay']);
  expect(sent[2].vars).toEqual({ id: plays()[0].id });
  await expect(page.getByRole('button', { name: /^Azul/ })).toHaveCount(0);
});

test('the log page is the not-found page for a visitor, and asks for no plays', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const body = request.postData();
    if (request.url().endsWith('/api/graphql') && body?.includes('"Plays"')) asked.push('Plays');
  });
  await page.goto('/plays');
  await expect(page.getByRole('heading', { name: 'This box is empty' })).toBeVisible();
  expect(asked).toEqual([]);
});
