import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { FROM_LIST } from '../utils/fromList';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { readCards } from '../data/gameCards';
import { SCORE_PAD_CARDS } from '../../test-fixtures/scorePadCards';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { stubGraphql } from './helpers/graphqlFetch';
import { loadSheet, saveSheet } from '../client/campaignStore';
import { recordFloor } from '../utils/campaignSheet';
import { hiddenLines } from '../utils/campaignPicker';
import { must, present } from '../../shared/must.ts';
import { openGameEnd, openSetup } from './helpers/ruleHelper';

vi.mock('../components/PdfReader', () => ({
  default: ({ actions, middle }: { actions?: ReactNode; middle?: ReactNode }) => (
    <section>
      {middle}
      {actions}
    </section>
  ),
}));
vi.mock('../components/LogAttemptSheet', () => ({
  default: ({ onSaved }: { onSaved: (id: string, c: { n: number }, won: boolean) => void }) => (
    <button type="button" onClick={() => onSaved('p1', { n: 1 }, true)}>
      Save won
    </button>
  ),
}));

const DCC = 'dungeon-crawler-carl-unstoppable';
const CARDS = readCards([
  ...SETUP_CARDS,
  ...SCORE_PAD_CARDS,
  {
    gameId: 'hogwarts-battle',
    kind: 'scoring',
    body: JSON.stringify({
      rules: [
        { id: 'r1', text: 'Win together.', counts: null, outcome: null, sources: [{ book: 1, page: 1, quote: 'q' }] },
      ],
    }),
  },
]);

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

async function open(slug: string, admin = false) {
  if (admin) {
    localStorage.setItem('gameroom:owner', '1');
    stubGraphql({
      Session: () => ({ session: { admin: true } }),
      Plays: () => ({ plays: [] }),
      CampaignStart: () => ({ campaignStart: null }),
    });
  }
  const router = createMemoryRouter(
    [
      {
        path: '/rules/:slug/:part?',
        element: (
          <CollectionFixture collection={SHELF} cards={CARDS}>
            <FilterProvider>
              <RulesPage />
            </FilterProvider>
          </CollectionFixture>
        ),
      },
    ],
    { initialEntries: [{ pathname: `/rules/${slug}`, state: FROM_LIST }] },
  );
  render(<RouterProvider router={router} />);
  await act(async () => {});
  return router;
}

const floorQuestion = () => screen.queryByText(/How did Floor/);
const gameQuestion = () => screen.queryByText(/How did Game/);
// The picker's line, which opens into its sheet.
const capsule = (title = 'Game 1') =>
  [...document.querySelectorAll<HTMLElement>('button[aria-haspopup="dialog"]')].find((b) =>
    b.textContent.startsWith(title),
  ) ?? null;

// The page's first draws are slow while its chunks and styles load, so no test is timed making them.
beforeAll(async () => {
  await open(DCC);
  openGameEnd();
  cleanup();
  await open('hogwarts-battle', true);
  openSetup();
  fireEvent.click(capsule()!);
  cleanup();
  vi.unstubAllGlobals();
});

describe('the campaign in the Rule Helper', () => {
  it('asks how the floor ended in a campaign', async () => {
    await open(DCC);
    openGameEnd();
    expect(floorQuestion()).not.toBeNull();
    expect(gameQuestion()).toBeNull();
  });

  it('asks nothing about a floor in Arcade', async () => {
    await open(DCC);
    openGameEnd();
    fireEvent.click(capsule('Floor 1')!);
    fireEvent.click(screen.getByRole('button', { name: 'Campaign' }));
    fireEvent.click(screen.getByRole('button', { name: /^Arcade/ }));
    expect(floorQuestion()).toBeNull();
  });

  it('asks another game about neither, and shows it no picker', async () => {
    await open('catan');
    openGameEnd();
    expect(floorQuestion()).toBeNull();
    expect(gameQuestion()).toBeNull();
    expect(screen.queryByText('Floor 1')).toBeNull();
    expect(screen.queryByText('Game 1')).toBeNull();
  });

  // slow-test: it follows one save through the whole page, from the stamp until the sheet closes.
  it('asks the owner how the game ended, stamps a first win and moves to the next in place', async () => {
    const router = await open('hogwarts-battle', true);
    openGameEnd();
    expect(floorQuestion()).toBeNull();
    fireEvent.click(await screen.findByText('Log the result'));
    vi.useFakeTimers();
    await act(() => Promise.resolve(fireEvent.click(screen.getByText('Save won'))));
    expect(screen.getByText('Game 1 won')).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(router.state.location.pathname).toBe('/rules/hogwarts-battle/game-2');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location).toHaveProperty('state', FROM_LIST);
    expect(router.state.preventScrollReset).toBe(true);
    // The sheet stays through the move, then closes.
    expect(screen.queryByRole('dialog', { name: 'Hogwarts Campaign' })).not.toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(3300));
    expect(screen.queryByRole('dialog', { name: 'Hogwarts Campaign' })).toBeNull();
    vi.useRealTimers();
  });

  it('has no game to ask the owner about in another game', async () => {
    await open(DCC, true);
    openGameEnd();
    await act(async () => {});
    expect(gameQuestion()).toBeNull();
    expect(floorQuestion()).not.toBeNull();
  });

  it('keeps the ticks of another floor’s steps when one is ticked', async () => {
    const key = `gameroom:setup:${DCC}`;
    const out = hiddenLines({ mode: 'campaign', floor: 1, fresh: true }, 'setup');
    const hidden = must(must(CARDS.get(DCC)?.setup).lines.find((l) => out.has(l.id))).id;
    localStorage.setItem(key, JSON.stringify([hidden]));
    localStorage.setItem(`${key}:players`, '2');
    await open(DCC);
    openSetup();
    fireEvent.click(present(document.querySelector<HTMLElement>('[role="checkbox"]')));
    expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toContain(hidden);
  });
});

describe('who plays a campaign game', () => {
  const countRows = () => screen.queryByText('How many are playing?');
  const crawler = (name: 'Carl' | 'Donut') => screen.queryByRole('button', { name });
  const onPage = () => document.querySelector('[data-helper-panel] [role="group"][aria-label="Who’s playing"]');

  it('is tapped on the dungeon drawn on the page, which stays for the visit', async () => {
    await open(DCC);
    openSetup();
    expect(onPage()).not.toBeNull();
    expect(countRows()).toBeNull();
    expect(screen.queryByRole('group', { name: 'Players' })).toBeNull();
    fireEvent.click(crawler('Carl')!);
    expect(capsule('Floor 1')).toHaveAccessibleName('Floor 1 with Donut');
    expect(onPage()).not.toBeNull();
  });

  it('gives way to the sheet, and comes back', async () => {
    await open(DCC);
    openSetup();
    fireEvent.click(capsule('Floor 1')!);
    expect(screen.getByRole('dialog', { name: 'Dungeon Crawler Carl' })).toBeInTheDocument();
    expect(onPage()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Close Dungeon/ }));
    expect(onPage()).not.toBeNull();
  });

  const triedFloor = () => {
    const sheet = loadSheet(DCC);
    saveSheet(DCC, recordFloor(sheet, 0, { ...must(sheet.floors[0]), cleared: false }));
  };

  it.each([
    ['a crawler was tapped before', () => localStorage.setItem(`gameroom:crew:${DCC}`, '"donut"')],
    ['a floor was tried', triedFloor],
  ])('is not drawn on the page once %s', async (_, before) => {
    before();
    await open(DCC);
    openSetup();
    expect(capsule('Floor 1')).not.toBeNull();
    expect(onPage()).toBeNull();
  });

  it('asks no Hogwarts reader which game, which the capsule says', async () => {
    await open('hogwarts-battle');
    openSetup();
    expect(screen.queryByText('Which game are you playing?')).toBeNull();
    expect(capsule()).not.toBeNull();
  });
});
