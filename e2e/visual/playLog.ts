// The owner’s play log (#627).
import type { Page } from '@playwright/test';
import { stubOperation, expect } from '../fixtures';
import { saveNames, type Scenario } from './kit';

/** The log's plays at and before the held day (PLAY_DAY), as the mockups drew them. */
const PLAY_DAY = new Date('2026-12-21T20:00:00Z');

function loggedPlays() {
  const day = (ago: number) => new Date(PLAY_DAY.getTime() - ago * 86_400_000).toISOString().slice(0, 10);
  const P = (name: string, score: number | null, won = false) => ({ name, score, won });
  const rows: [string, number, ReturnType<typeof P>[]][] = [
    ['7-wonders', 0, [P('Maya', 99, true), P('Jess', 97), P('Sam', 65)]],
    ['azul', 6, [P('Jess', 78, true), P('Sam', 64)]],
    ['bananagrams', 6, [P('Sam', null, true), P('Jess', null), P('Maya', null), P('Leo', null)]],
    ['catan', 14, [P('Leo', null, true), P('Jess', null), P('Sam', null), P('Priya', null)]],
    [
      'codenames',
      22,
      [P('Sam', null, true), P('Leo', null, true), P('Ana', null, true), P('Jess', null), P('Maya', null)],
    ],
    ['7-wonders', 29, [P('Jess', 71, true), P('Maya', 66), P('Sam', 58)]],
    ['azul', 35, [P('Maya', null, true), P('Jess', null)]],
  ];
  return rows.map(([gameId, ago, players], i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    gameId,
    part: '',
    playedOn: day(ago),
    createdAt: 100 - i,
    players,
  }));
}

/** The owner's log page (#627), its plays answered by `plays`, the clock held at PLAY_DAY. */
async function ownerLog(page: Page, plays = loggedPlays(), path = '/plays'): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('gameroom:owner', '1'));
  await stubOperation(page, 'Session', () => ({ session: { admin: true } }));
  await stubOperation(page, 'Plays', () => ({ plays }));
  await page.clock.install({ time: PLAY_DAY });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: 'Plays' })).toBeVisible();
}

/** The owner's play log (#627): its page and its sheet. */
export const PLAY_LOG: Scenario[] = [
  {
    name: 'plays-page',
    open: async (page) => {
      await ownerLog(page);
      await expect(page.getByRole('heading', { name: 'November' })).toBeVisible();
    },
  },
  {
    name: 'plays-game',
    open: async (page) => {
      await ownerLog(page, loggedPlays(), '/plays?game=7-wonders');
      await expect(page.getByText('2 plays')).toBeVisible();
    },
  },
  {
    name: 'plays-empty',
    open: async (page) => {
      await ownerLog(page, []);
      await expect(page.getByText('No plays yet')).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-new',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: 'Log a play' }).click();
      await page
        .getByRole('dialog', { name: 'Log a play' })
        .getByRole('button', { name: '7 Wonders', exact: true })
        .click();
      await expect(page.getByRole('dialog', { name: 'Log a play of 7 Wonders' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-coop',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: 'Log a play' }).click();
      await page
        .getByRole('dialog', { name: 'Log a play' })
        .getByRole('button', { name: 'Pandemic', exact: true })
        .click();
      await expect(page.getByRole('radio', { name: 'We lost' })).toBeAttached();
    },
  },
  {
    name: 'plays-sheet-edit',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: /^7 Wonders.*Today/ }).click();
      await expect(page.getByRole('button', { name: 'Delete play' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-players',
    open: async (page) => {
      await saveNames(page, ['Leo', 'Lena', 'Priya']);
      await ownerLog(page);
      await page.getByRole('button', { name: /^7 Wonders.*Today/ }).click();
      await page.getByRole('button', { name: /^Who played/ }).click();
      const players = page.getByRole('dialog', { name: 'Who played' });
      await players.getByRole('button', { name: 'Add player' }).click();
      await players.getByRole('combobox').nth(3).fill('L');
      // the centered sheet grew under the pointer, which would hover whatever slid beneath it
      await page.mouse.move(0, 0);
      await expect(page.getByRole('group', { name: 'Recent players' })).toBeVisible();
    },
  },
  {
    name: 'plays-sheet-winner',
    open: async (page) => {
      await ownerLog(page);
      await page.getByRole('button', { name: /^Codenames/ }).click();
      await page.getByRole('button', { name: /^Who played/ }).click();
      await expect(page.getByRole('checkbox', { name: 'Ana' })).toBeChecked();
    },
  },
];
