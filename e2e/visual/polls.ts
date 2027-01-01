// The game night poll page’s states (#291).
import { GAMES } from '../games';
import type { Page } from '@playwright/test';
import { stubOperation, expect, refusal } from '../fixtures';
import { answer, type Scenario } from './kit';

/** A poll of the shelf's first three games, closing on a fixed day so its date never moves. */
const pollOf = (over: Record<string, unknown> = {}) => ({
  id: '0123456789abcdef',
  title: 'Game night',
  games: GAMES.slice(0, 3).map((g) => g.slug),
  addedGames: [],
  closesAt: Date.UTC(2030, 0, 8, 12),
  ballots: [
    { name: 'Sam', alias: null, picks: [GAMES[0].slug, GAMES[1].slug] },
    { name: 'Priya', alias: null, picks: [GAMES[0].slug] },
    { name: 'Alex', alias: null, picks: [GAMES[0].slug, GAMES[2].slug] },
  ],
  masked: false,
  mine: null,
  ...over,
});

const WINGSPAN = {
  key: 'bgg:266192',
  name: 'Wingspan',
  players: '1–5',
  dur: '1 hr 10 min',
  img: null,
  addedBy: 'Dana',
  awards: [{ name: 'Kennerspiel des Jahres', year: 2019, result: 'Winner' }],
};

/** The poll's page, its Poll answered with `poll` (or with what the test says), signed out as a friend is. */
const pollPage = (poll: unknown, extra?: (page: Page) => Promise<void>) => async (page: Page) => {
  await stubOperation(page, 'Poll', () => poll);
  await extra?.(page);
  await page.goto('/poll/0123456789abcdef');
  // The loading header is a heading too (sr-only), so a heading alone says nothing about the poll having arrived.
  await expect(page.getByText('Loading…')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Game night' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Vote for / }).first()).toBeVisible();
};

/** The poll's writes failing, and its link closed, as a poll's states need them. */
const failBallots = (page: Page) =>
  stubOperation(page, 'SetBallot', () => refusal(500, 'INTERNAL_SERVER_ERROR', 'Server error'));

const closedPoll = (page: Page) =>
  stubOperation(page, 'Poll', () => refusal(404, 'NOT_FOUND', 'This poll has closed, or the link is wrong'));

const wingspanSearch = (page: Page) =>
  answer(page, 'SearchPollGames', {
    searchPollGames: [
      {
        id: 266192,
        name: 'Wingspan',
        year: 2019,
        players: '1–5',
        dur: '1 hr 10 min',
        desc: 'Attract a beautiful and diverse collection of birds to your wildlife preserves.',
        img: null,
      },
      {
        id: 300000,
        name: 'Wingspan: Oceania Expansion',
        year: 2020,
        players: '1–5',
        dur: '1 hr',
        desc: 'Adds birds from Oceania, a new bonus card type and more.',
        img: null,
      },
    ],
  });

/** The game night poll page's states (#291). */
export const POLL: Scenario[] = [
  { name: 'poll-empty', open: pollPage({ poll: pollOf({ ballots: [] }) }) },
  { name: 'poll-votes', open: pollPage({ poll: pollOf() }) },
  {
    // The filters it was made with, set and locked.
    name: 'poll-locked',
    open: pollPage({
      poll: pollOf({ filters: { players: 4, maxMins: 60, exactMins: 0, keywords: ['strategy'], search: '' } }),
    }),
  },
  {
    // Who voted: a phone writes them beside the button, and a wider screen shows them on a Tab or a press and hold.
    name: 'poll-voters',
    open: async (page) => {
      await pollPage({ poll: pollOf() })(page);
      if ((page.viewportSize()?.width ?? 0) <= 768) {
        const names = page.getByRole('button', { name: 'Voted by Sam, Priya, Alex' });
        await names.click();
        await expect(names).toHaveAttribute('aria-expanded', 'true');
        return;
      }
      const tick = page.getByRole('button', { name: /^Vote for .*\(3 votes\)/ });
      await tick.focus();
      await tick.press('Shift');
      await tick.dispatchEvent('keyup', { key: 'Tab' });
      await expect(page.getByRole('tooltip')).toBeVisible();
    },
  },
  {
    // One anonymous voter swaps every name for a Clue character.
    name: 'poll-anonymous',
    open: pollPage({
      poll: pollOf({
        masked: true,
        ballots: [
          { name: 'Mrs. Peacock', alias: 'Mrs. Peacock', picks: [GAMES[0].slug, GAMES[1].slug] },
          { name: 'Colonel Mustard', alias: 'Colonel Mustard', picks: [GAMES[0].slug] },
        ],
        mine: { name: '', alias: 'Professor Plum', picks: [GAMES[0].slug] },
      }),
    }),
  },
  {
    name: 'poll-mine',
    open: pollPage({ poll: pollOf({ mine: { name: 'Jordan', picks: [GAMES[1].slug, GAMES[2].slug] } }) }),
  },
  {
    name: 'poll-name',
    open: async (page) => {
      await pollPage({ poll: pollOf() })(page);
      await page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[1].name} `) }).click();
      await expect(page.getByRole('dialog', { name: "Who's voting?" })).toBeVisible();
    },
  },
  {
    name: 'poll-failed',
    open: async (page) => {
      await failBallots(page);
      await pollPage({ poll: pollOf({ mine: { name: 'Jordan', picks: [GAMES[1].slug] } }) })(page);
      await page.getByRole('button', { name: new RegExp(`^Vote for ${GAMES[2].name} `) }).click();
      await expect(page.getByRole('alert')).toContainText("That tick didn't save");
    },
  },
  {
    name: 'poll-added',
    open: pollPage({
      poll: pollOf({
        addedGames: [WINGSPAN],
        ballots: [
          { name: 'Dana', picks: ['bgg:266192', GAMES[0].slug] },
          { name: 'Sam', picks: ['bgg:266192'] },
        ],
      }),
    }),
  },
  {
    name: 'poll-add',
    open: async (page) => {
      await pollPage({ poll: pollOf() }, wingspanSearch)(page);
      await page.getByRole('button', { name: 'Suggest a game' }).click();
      const sheet = page.getByRole('dialog', { name: 'Suggest a game' });
      await sheet.getByLabel('Your first name').fill('Dana');
      await sheet.getByLabel('Search').fill('wingspan');
      await sheet.getByRole('button', { name: 'Search' }).click();
      await expect(sheet.getByRole('button', { name: 'Add Wingspan', exact: true })).toBeVisible();
    },
  },
  {
    name: 'poll-closed',
    open: async (page) => {
      await closedPoll(page);
      await page.goto('/poll/0123456789abcdef');
      await expect(page.getByRole('heading', { level: 1, name: /has closed/ })).toBeVisible();
    },
  },
];
