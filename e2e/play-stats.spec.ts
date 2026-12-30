import type { Page } from '@playwright/test';
import { test, expect, stubOperation } from './fixtures';

// What the play log adds up to: the stats page and the dusty shelf, both the owner's alone. On a phone.
test.use({ viewport: { width: 402, height: 874 } });

/** The day `ago` days before today, as the log keeps it. */
function daysAgo(ago: number): string {
  const day = new Date();
  day.setDate(day.getDate() - ago);
  return day.toLocaleDateString('en-CA');
}

const play = (n: number, gameId: string, ago: number, players: string[], won: string[]) => ({
  id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  gameId,
  part: '',
  playedOn: daysAgo(ago),
  createdAt: 100 - n,
  houseRules: [],
  players: players.map((name) => ({ name, score: null, won: won.includes(name) })),
});
/** Ten plays: Azul five times, most of them Priya's, two of Pandemic, and older ones. */
const PLAYS = [
  play(1, 'azul', 0, ['Dana', 'Priya'], ['Priya']),
  play(2, 'pandemic', 1, ['Dana', 'Priya'], ['Dana', 'Priya']),
  play(3, 'azul', 3, ['Dana', 'Priya'], ['Priya']),
  play(4, 'azul', 5, ['Dana', 'Priya'], ['Priya']),
  play(5, 'pandemic', 8, ['Dana', 'Priya'], []),
  play(6, 'azul', 9, ['Dana', 'Priya'], ['Dana']),
  play(7, 'azul', 11, ['Dana', 'Priya'], ['Priya']),
  play(8, 'catan', 40, ['Dana', 'Priya'], ['Dana']),
  play(9, 'catan', 70, ['Dana', 'Priya'], ['Dana']),
  play(10, 'risk', 420, ['Dana', 'Priya'], ['Priya']),
];

/** The owner's browser: it was signed in before (useAuth's flag), and the session still says so. */
async function asOwner(page: Page, plays: typeof PLAYS) {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'Plays', () => ({ plays }));
}

test('the log leads to its stats, and they to the dusty shelf, where a tap blows the dust off', async ({ page }) => {
  await asOwner(page, PLAYS);
  await page.goto('/plays');
  await page.getByRole('link', { name: 'Play stats' }).click();
  await expect(page.getByText(/^10 plays of 4 games since /)).toBeVisible();
  const most = page.getByRole('region', { name: 'Most played' });
  await expect(most.getByRole('button', { name: '5 plays of Azul' })).toHaveAttribute('aria-pressed', 'true');
  await most.getByRole('button', { name: '2 plays of Catan' }).click();
  await expect(most.getByText(/^Dana wins it most, twice\./)).toBeVisible();

  const wins = page.getByRole('region', { name: 'Who wins' });
  await expect(wins.getByRole('heading', { name: 'Priya wears the crown' })).toBeVisible();
  await wins.getByRole('button', { name: /Dana/ }).click();
  await expect(wins.getByText('Dana wins most at Catan')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Won together' })).toContainText('Won 1 of 2');

  await page.getByRole('link', { name: 'See the dusty shelf' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The dusty shelf' })).toBeVisible();
  const risk = page.getByRole('button', { name: /^Risk\. Last played 13 months ago\./ });
  await risk.click();
  const card = page.getByRole('dialog', { name: 'Risk' });
  await card.getByRole('button', { name: 'Play it tonight' }).click();
  await expect(risk).toHaveAccessibleName(/On for tonight\.$/);
  await card.getByRole('button', { name: 'Close Risk' }).click();
  await expect(card).toHaveCount(0);
  await expect(risk).toBeFocused();
  await page.getByRole('button', { name: 'Just played' }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Played in the last month');
});

test('the first few plays show as they are, with what opens next', async ({ page }) => {
  await asOwner(page, PLAYS.slice(0, 2));
  await page.goto('/stats');
  await expect(page.getByRole('heading', { name: /^Two plays in/ })).toBeVisible();
  await expect(page.getByText('3 more plays to go')).toBeVisible();
  await expect(page.getByText('8 more plays to go')).toBeVisible();
  await page.getByRole('button', { name: 'Log a play' }).click();
  await expect(page.getByRole('dialog', { name: 'Log a play' })).toBeVisible();
  // Back goes to the log.
  await page.getByRole('button', { name: 'Close Log a play' }).click();
  await page.getByRole('link', { name: '← Plays' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plays' })).toBeVisible();
});

for (const path of ['/stats', '/shelf']) {
  test(`${path} is the not-found page for a visitor, and asks for no plays`, async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/api/graphql') && request.postData()?.includes('"Plays"')) asked.push('Plays');
    });
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'This box is empty' })).toBeVisible();
    expect(asked).toEqual([]);
  });
}
