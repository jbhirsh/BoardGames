import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GamePopup from '../components/GamePopup';
import { reopening } from '../client/popupReopen';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { PlayLogContext, type PlayLog } from '../context/playLogValue';
import type { Game } from '../data/types';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { operations, stubGraphql } from './helpers/graphqlFetch';
import { fakeLog } from './helpers/padLog';
import { stubResizeObserver } from './helpers/stubResizeObserver';

// A game's pop-up leads anyone to its History (#627); logging is on that page.

const AZUL = SHELF.find((g) => g.slug === 'azul')!;
const DECK = SHELF.find((g) => g.slug === 'card-deck')!;

const log: PlayLog = fakeLog();
beforeEach(() => stubResizeObserver());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function popup(game: Game, admin: boolean, shown?: string) {
  return (
    <AuthContext.Provider value={{ admin, loaded: true, refresh: async () => {} }}>
      <PlayLogContext.Provider value={log}>
        <CollectionFixture>
          <MemoryRouter>
            <FilterProvider>
              <Routes>
                <Route
                  path="/"
                  element={<GamePopup game={game} shown={shown ? { name: shown } : undefined} onClose={() => {}} />}
                />
                <Route path="/plays" element={<h1>The log</h1>} />
              </Routes>
            </FilterProvider>
          </MemoryRouter>
        </CollectionFixture>
      </PlayLogContext.Provider>
    </AuthContext.Provider>
  );
}

describe('a game’s pop-up', () => {
  it.each([
    ['a visitor', false],
    ['the owner', true],
  ])('leads %s to the game’s History, with no way to log beside the ✕ and nothing asked', async (_who, admin) => {
    const spy = stubGraphql({});
    render(popup(AZUL, admin));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /^Log a play/ })).toBeNull();
    const history = screen.getByRole('link', { name: 'History of Azul' });
    expect(history).toHaveAttribute('href', '/plays?game=azul');
    expect(history.querySelector('svg')).not.toBeNull();
    expect(operations(spy)).toEqual([]);
    fireEvent.click(history);
    expect(screen.getByRole('heading', { name: 'The log' })).toBeInTheDocument();
  });

  it('marks its history entry on the way to History, for Back to open it again', async () => {
    window.history.replaceState(null, '');
    render(popup(AZUL, false));
    await act(async () => {});
    expect(reopening()).toBeUndefined();
    fireEvent.click(screen.getByRole('link', { name: 'History of Azul' }));
    expect(reopening()).toEqual({ anchor: 'game-azul', name: 'Azul' });
    window.history.replaceState(null, '');
  });

  it('names the game inside a box that it is turned to, and leads to the box’s History', () => {
    render(popup(DECK, false, 'Hearts'));
    expect(screen.getByRole('link', { name: 'History of Hearts' })).toHaveAttribute('href', '/plays?game=card-deck');
  });
});
