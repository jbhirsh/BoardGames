// The play stats page.
import { PLAY_DAY, loggedPlays, ownerLog, type Scenario } from './kit';
import type { Page } from '@playwright/test';
import { expect } from '../fixtures';

/** A year of the log for its stats and shelf, with co-op wins and losses and long unplayed games. */
function yearOfPlays() {
  const [J, M, S, L] = ['Jess', 'Maya', 'Sam', 'Leo'];
  const rows: [string, number, string[], string[]][] = [
    ['pandemic', 3, [J, M, S], [J, M, S]],
    ['azul', 8, [J, M], [M]],
    ['uno', 40, [J, S, L], [S]],
    ['pandemic', 52, [J, M], []],
    ['azul', 60, [J, M, S], [M]],
    ['ticket-to-ride', 95, [J, L], [J]],
    ['azul', 120, [J, S], [J]],
    ['hogwarts-battle', 150, [J, M, S, L], [J, M, S, L]],
    ['dominion', 210, [J, M], [M]],
    ['risk', 300, [M, S, L], [L]],
    ['mysterium', 400, [J, M, S], [J, M, S]],
  ];
  const older = rows.map(([gameId, ago, players, won], i) => ({
    id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
    gameId,
    part: '',
    playedOn: new Date(PLAY_DAY.getTime() - ago * 86_400_000).toISOString().slice(0, 10),
    createdAt: 50 - i,
    houseRules: [],
    players: players.map((name) => ({ name, score: null, won: won.includes(name) })),
  }));
  return [...loggedPlays(), ...older].sort((a, b) => b.playedOn.localeCompare(a.playedOn));
}

/** The owner's play stats (/stats), once the plays are in. */
async function ownerStats(page: Page, plays: ReturnType<typeof loggedPlays>): Promise<void> {
  await ownerLog(page, plays, '/stats', 'Play stats');
  await expect(page.getByText(/Only you see this\.$/)).toBeVisible();
}

/** The owner's dusty shelf (/shelf), once its boxes stand on it. */
async function ownerShelf(page: Page, plays: ReturnType<typeof loggedPlays> = yearOfPlays()): Promise<void> {
  await ownerLog(page, plays, '/shelf', 'The dusty shelf');
  await expect(page.getByText(/Only you can see this page\.$/)).toBeVisible();
}

/** Brings `name`'s panel to the top of the screen. */
async function toPanel(page: Page, name: string, role: 'region' | 'dialog' = 'region'): Promise<void> {
  await page
    .getByRole(role, { name })
    .evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 16, behavior: 'instant' }));
}

/** What the play log adds up to: stats, from the first plays to a year's, and the dusty shelf. */
export const PLAY_STATS: Scenario[] = [
  { name: 'stats-most-played', open: (page) => ownerStats(page, yearOfPlays()) },
  {
    name: 'stats-list',
    open: async (page) => {
      await ownerStats(page, yearOfPlays());
      await page.getByRole('button', { name: /^See all \d+ games/ }).click();
      await toPanel(page, 'Every game played');
    },
  },
  {
    name: 'stats-podium',
    open: async (page) => {
      await ownerStats(page, yearOfPlays());
      await toPanel(page, 'Who wins');
    },
  },
  {
    name: 'stats-missing',
    open: async (page) => {
      await ownerStats(page, yearOfPlays());
      await toPanel(page, 'Not played lately');
    },
  },
  { name: 'stats-first-plays', open: (page) => ownerStats(page, loggedPlays().slice(0, 4)) },
  {
    name: 'stats-still-in-the-box',
    open: async (page) => {
      await ownerStats(page, loggedPlays().slice(0, 4));
      await toPanel(page, 'Most played');
    },
  },
  { name: 'stats-empty', open: (page) => ownerStats(page, []) },
  { name: 'shelf-dustiest', open: (page) => ownerShelf(page) },
  {
    name: 'shelf-just-played',
    open: async (page) => {
      await ownerShelf(page);
      await page.getByRole('button', { name: 'Just played' }).click();
    },
  },
  {
    name: 'shelf-card',
    open: async (page) => {
      await ownerShelf(page);
      await page.getByRole('button', { name: /^Mysterium\. / }).click();
      await page.getByRole('button', { name: 'Play it tonight' }).click();
      await expect(page.getByRole('dialog', { name: 'Mysterium' })).toBeVisible();
      await toPanel(page, 'Mysterium', 'dialog');
      await page.evaluate(() => window.scrollBy({ top: -260, behavior: 'instant' }));
    },
  },
  { name: 'shelf-empty-log', open: (page) => ownerShelf(page, []) },
];
