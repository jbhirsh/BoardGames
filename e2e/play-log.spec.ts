import type { Page } from '@playwright/test';
import { test, expect, stubOperation } from './fixtures';

// The play log (#627): a pad saves on win, Undo, offline plays sent later. On a phone.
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
      houseRules: [],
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
      houseRules: [],
      players: [
        { name: 'Sam', score: null, won: false },
        { name: 'Leo', score: null, won: true },
      ],
    },
  ];
}

test('a play logged from the log page goes to the log, and an edit and a delete after it', async ({ page }) => {
  await asOwner(page);
  const sent: { op: string; vars: unknown }[] = [];
  // The log as the server keeps it: what the page saves, edits and deletes changes what it reads back.
  let server = plays();
  type Sent = (typeof server)[number];
  await stubOperation(page, 'Plays', () => ({ plays: server }));
  await stubOperation(page, 'LogPlay', (vars) => {
    sent.push({ op: 'LogPlay', vars });
    server = [{ ...(vars.play as Sent), houseRules: [], createdAt: 3 }, ...server];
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
  await sheet.getByRole('button', { name: /^Who played/ }).click();
  const players = page.getByRole('dialog', { name: 'Who played' });
  await players.getByRole('textbox').nth(0).fill('Ana');
  await players.getByRole('textbox').nth(1).fill('Ben');
  await page.getByRole('checkbox', { name: 'Ben' }).check();
  await players.getByRole('button', { name: 'Done' }).click();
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
  await edit.getByRole('button', { name: /^Who played/ }).click();
  await page.getByRole('checkbox', { name: 'Sam' }).check();
  await page.getByRole('dialog', { name: 'Who played' }).getByRole('button', { name: 'Done' }).click();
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

test('a visitor reads the history, with nothing to log or change', async ({ page }) => {
  await stubOperation(page, 'Plays', () => ({
    plays: [
      {
        id: '0b7f4c1e-6a1d-4c3a-9a55-1f2e3d4c5b6a',
        gameId: '7-wonders',
        part: '',
        playedOn: '2026-12-19',
        createdAt: 1,
        chapter: '',
        houseRules: [],
        players: [{ name: 'Jess', score: 50, won: true }],
      },
    ],
  }));
  await page.goto('/plays');
  await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '7 Wonders' })).toContainText('Jess 50');
  await expect(page.getByRole('button', { name: 'Log a play' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Dusty shelf' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Play stats' })).toBeVisible();
});

test('a co-op game is logged as lost', async ({ page }) => {
  await asOwner(page);
  let sent: unknown;
  await stubOperation(page, 'Plays', () => ({ plays: [] }));
  await stubOperation(page, 'LogPlay', (vars) => {
    sent = vars.play;
    return { logPlay: { id: (vars.play as { id: string }).id } };
  });
  await page.goto('/plays');
  await page.getByRole('button', { name: 'Log a play' }).click();
  await page.getByRole('button', { name: 'Pandemic', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Log a play of Pandemic' });
  await sheet.getByRole('button', { name: /^Who played/ }).click();
  const players = page.getByRole('dialog', { name: 'Who played' });
  await players.getByRole('textbox').nth(0).fill('Ana');
  await players.getByRole('button', { name: 'Done' }).click();
  await sheet.getByText('We lost').click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(() => sent)
    .toEqual(expect.objectContaining({ players: [{ name: 'Ana', score: null, won: false }] }));
});

test('names sit two to a row in Log a play, and a long one takes a row of its own', async ({ page }) => {
  await asOwner(page);
  await stubOperation(page, 'Plays', () => ({ plays: plays() }));
  await page.goto('/plays');
  await page.getByRole('button', { name: 'Log a play' }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('7 Won');
  await page.getByRole('button', { name: '7 Wonders' }).click();
  await page
    .getByRole('dialog', { name: 'Log a play of 7 Wonders' })
    .getByRole('button', { name: /^Who played/ })
    .click();
  const players = page.getByRole('dialog', { name: 'Who played' });
  const add = players.getByRole('button', { name: 'Add player' });
  await add.click();
  await add.click();
  const boxes = players.getByRole('textbox');
  const place = async (i: number) => (await boxes.nth(i).boundingBox())!;
  const half = (await place(0)).width;
  expect((await place(1)).y).toBe((await place(0)).y);
  // The second of a row: it drops to its own, and the third comes up beside the first.
  await boxes.nth(1).fill('Bartholomew Featherston');
  await expect.poll(async () => (await place(1)).width).toBeGreaterThan(half * 1.8);
  await expect.poll(async () => (await place(2)).y).toBe((await place(0)).y);
  await expect.poll(async () => (await place(1)).y).toBeGreaterThan((await place(0)).y);
  await boxes.nth(1).fill('Bo');
  await expect.poll(async () => (await place(1)).width).toBe(half);
});
