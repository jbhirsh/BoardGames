import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import TimerPage from '../components/TimerPage';
import FirstPlayerPage from '../components/FirstPlayerPage';
import type { GamesData } from '../context/gamesContextValue';
import { CollectionFixture } from './helpers/GamesFixture';
import { readCards } from '../data/gameCards';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';

// /timer/:slug and /first/:slug? (components/TimerPage.tsx, FirstPlayerPage.tsx).

/** The fixture's cards, and no collection to name the game unless `games` brings it. */
function renderPage(path: string, games: Partial<GamesData> = { collection: [] }) {
  const routes = (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/timer/:slug" element={<TimerPage />} />
        <Route path="/first/:slug?" element={<FirstPlayerPage />} />
      </Routes>
    </MemoryRouter>
  );
  return render(<CollectionFixture {...games}>{routes}</CollectionFixture>);
}

beforeEach(() => localStorage.clear());

describe('TimerPage', () => {
  it('shows the not-found page for a game whose rulebook gives no turn length', () => {
    renderPage('/timer/catan');
    expect(screen.getByRole('heading', { level: 1, name: 'No timer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  it('waits for the cards, the collection already in', () => {
    renderPage('/timer/catan', { cards: undefined, cardsStatus: 'loading' });
    expect(screen.queryByRole('heading', { name: 'No timer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("says the timer didn't load when the cards didn't, and asks again on Try again", () => {
    const reload = vi.fn();
    renderPage('/timer/catan', { cards: undefined, cardsStatus: 'failed', reload });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: 'No timer' })).not.toBeInTheDocument();
  });

  it('saves nothing for a slug that has no timer', () => {
    renderPage('/timer/not-a-game');
    expect(localStorage.length).toBe(0);
  });

  it("opens a game's timer at its rulebook's length, under the Table Timer heading", () => {
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.getByRole('heading', { level: 1, name: 'Table Timer' })).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveAccessibleName('1:30');
  });

  it('goes round the teams with Next team and keeps the turn for next time', () => {
    const first = renderPage('/timer/cranium');
    const next = () => {
      fireEvent.click(screen.getByRole('button', { name: /turn\. Show the turn order/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Next team' }));
    };
    next();
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
    next();
    expect(screen.getByRole('button', { name: /Team 1's turn/ })).toBeInTheDocument();
    next();
    first.unmount();
    renderPage('/timer/cranium');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });

  it('fixes a saved turn that no longer fits the number of teams', () => {
    localStorage.setItem('timer:cranium:teams', '2');
    localStorage.setItem('timer:cranium:team', '9');
    renderPage('/timer/cranium');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });

  it('gives a team game its two teams by name, with no Teams setting', () => {
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.getByRole('button', { name: /Team Glad's turn/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Turn length/ }));
    expect(screen.queryByRole('button', { name: 'More teams' })).not.toBeInTheDocument();
  });

  it('names the game in the header and the tab title, or its slug while the games query lacks it', () => {
    const first = renderPage('/timer/poetry-for-neanderthals', {});
    expect(screen.getByText('Poetry for Neanderthals')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Poetry for Neanderthals box art' })).toBeInTheDocument();
    expect(document.title).toBe('Poetry for Neanderthals table timer · The Game Room');
    first.unmount();
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.getByText('poetry-for-neanderthals')).toBeInTheDocument();
    expect(document.title).toBe('poetry-for-neanderthals table timer · The Game Room');
  });

  it('greys the header only while the games query is out and has not brought the game', () => {
    const out = renderPage('/timer/poetry-for-neanderthals', { collection: [], collectionStatus: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    out.unmount();
    const arrived = renderPage('/timer/poetry-for-neanderthals', { collectionStatus: 'loading' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    arrived.unmount();
    renderPage('/timer/poetry-for-neanderthals', { collection: [], collectionStatus: 'failed' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('reads a tab’s own length when the address names the tab', () => {
    const tab = SETUP_CARDS.find((c) => c.gameId === 'taboo')!;
    const cards = readCards([
      { ...tab, gameId: 'card-deck.euchre', body: JSON.stringify({ ...JSON.parse(tab.body), turnSeconds: 30 }) },
    ]);
    renderPage('/timer/card-deck?game=euchre', { collection: [], cards });
    expect(screen.getByRole('timer')).toHaveAccessibleName('0:30');
  });

  it('keeps such a tab’s saved teams apart from the game’s', () => {
    const tab = SETUP_CARDS.find((c) => c.gameId === 'taboo')!;
    const body = JSON.stringify({ ...JSON.parse(tab.body), turnSeconds: 30, teamTimer: false });
    localStorage.setItem('timer:card-deck.euchre:teams', '4');
    renderPage('/timer/card-deck?game=euchre', {
      collection: [],
      cards: readCards([{ ...tab, gameId: 'card-deck.euchre', body }]),
    });
    expect(screen.getByRole('button', { name: '4 teams. Change settings' })).toBeInTheDocument();
  });

  it('waits for the cards, and says so when they never come', () => {
    const none = { collection: [], cards: new Map() };
    const out = renderPage('/timer/cranium', { ...none, collectionStatus: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
    out.unmount();
    const reload = vi.fn();
    renderPage('/timer/cranium', { ...none, collectionStatus: 'failed', reload });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalled();
  });

  it('fills the screen below its header, never under 480px', () => {
    const inner = window.innerHeight;
    try {
      window.innerHeight = 1000;
      const tall = renderPage('/timer/poetry-for-neanderthals');
      expect(screen.getByRole('timer').closest('[style]')).toHaveStyle({ minHeight: '954px' });
      tall.unmount();
      window.innerHeight = 300;
      renderPage('/timer/poetry-for-neanderthals');
      expect(screen.getByRole('timer').closest('[style]')).toHaveStyle({ minHeight: '480px' });
    } finally {
      window.innerHeight = inner;
    }
  });

  it('keeps the number of teams from the settings, and the turn inside it', () => {
    localStorage.setItem('timer:cranium:teams', '3');
    localStorage.setItem('timer:cranium:team', '3');
    renderPage('/timer/cranium');
    expect(screen.getByRole('button', { name: /Team 3's turn/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '3 teams. Change settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fewer teams' }));
    expect(localStorage.getItem('timer:cranium:teams')).toBe('2');
    expect(localStorage.getItem('timer:cranium:team')).toBe('2');
    expect(screen.getByRole('button', { name: '2 teams. Change settings' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More teams' }));
    expect(localStorage.getItem('timer:cranium:teams')).toBe('3');
    expect(screen.getByRole('button', { name: /Team 2's turn/ })).toBeInTheDocument();
  });

  it.each([
    ['a string', '"4"'],
    ['a number too big to count', '1e999'],
    ['an object', '{"n":4}'],
  ])('ignores saved teams that are %s', (_what, saved) => {
    localStorage.setItem('timer:cranium:teams', saved);
    localStorage.setItem('timer:cranium:team', saved);
    renderPage('/timer/cranium');
    expect(screen.getByRole('button', { name: '2 teams. Change settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Team 1's turn/ })).toBeInTheDocument();
  });

  it('reads saved numbers of teams and turns', () => {
    localStorage.setItem('timer:cranium:teams', '4');
    localStorage.setItem('timer:cranium:team', '3');
    renderPage('/timer/cranium');
    expect(screen.getByRole('button', { name: '4 teams. Change settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Team 3's turn/ })).toBeInTheDocument();
  });

  it('is the timer alone: Who goes first is its own page', () => {
    renderPage('/timer/poetry-for-neanderthals');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('FirstPlayerPage', () => {
  it('opens the picker on its own, with no game’s rule', () => {
    renderPage('/first');
    expect(screen.getByRole('heading', { level: 1, name: 'Who goes first' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
    expect(screen.queryByText(/The rulebook says/)).not.toBeInTheDocument();
  });

  it.each(['loading', 'failed'] as const)('offers the picker while the games query is %s', (collectionStatus) => {
    renderPage('/first/catan', { collection: [], cards: new Map(), collectionStatus });
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
  });

  it('shows the owner’s own starting line with no page, and none without team names', () => {
    const card = SETUP_CARDS.find((c) => c.gameId === 'poetry-for-neanderthals')!;
    const facts = JSON.parse(card.body) as Record<string, unknown>;
    const withFacts = (change: object) => ({
      collection: [],
      cards: readCards([{ ...card, body: JSON.stringify({ ...facts, ...change }) }]),
    });
    const own = renderPage(
      '/first/poetry-for-neanderthals',
      withFacts({ startingTeam: { text: 'Glad starts.', sources: [] } }),
    );
    expect(screen.getByText('Glad starts.')).toBeInTheDocument();
    expect(screen.queryByText(/^p\./)).not.toBeInTheDocument();
    own.unmount();
    renderPage('/first/poetry-for-neanderthals', withFacts({ teamNames: undefined }));
    expect(screen.queryByText(/goes first and picks/)).not.toBeInTheDocument();
  });

  it("opens a game's page with its rulebook's rule, under its name", () => {
    renderPage('/first/poetry-for-neanderthals');
    expect(screen.getByRole('heading', { level: 1, name: 'Who goes first' })).toBeInTheDocument();
    expect(screen.getByText('poetry-for-neanderthals')).toBeInTheDocument();
    expect(screen.getByText(/Team Glad goes first/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spin' })).toBeInTheDocument();
  });

  it('shows no rule for a game whose rulebook gives none', () => {
    renderPage('/first/catan');
    expect(screen.queryByText(/The rulebook says/)).not.toBeInTheDocument();
  });

  it('greys its header while the collection that names the game is still out', () => {
    renderPage('/first/catan', { collection: [], comingSoon: [], collectionStatus: 'loading' });
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows the game’s own name and art at once when it is in, even while the collection reloads', () => {
    renderPage('/first/catan', { collectionStatus: 'loading' });
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByText('Catan')).toBeInTheDocument();
  });

  it('does not grey the header once the collection is in, whether or not it has the game', () => {
    renderPage('/first/not-a-game');
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByText('not-a-game')).toBeInTheDocument();
  });
});

describe('FirstPlayerPage with the cards unloaded', () => {
  it("says the cards didn't load beside the picker, and asks again on Try again", () => {
    const reload = vi.fn();
    renderPage('/first/catan', { cards: undefined, cardsStatus: 'failed', reload });
    expect(screen.getByRole('alert')).toHaveTextContent("Setup and score cards didn't load.");
    expect(screen.getByRole('group', { name: 'Who goes first' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('says nothing while the cards load', () => {
    renderPage('/first/catan', { cards: undefined, cardsStatus: 'loading' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
