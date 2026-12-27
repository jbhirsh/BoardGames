import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GamePopup from '../components/GamePopup';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { PlayLogContext, type PlayLog } from '../context/playLogValue';
import type { Game } from '../data/types';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { operations, stubGraphql } from './helpers/graphqlFetch';
import { fakeLog } from './helpers/padLog';
import { stubResizeObserver } from './helpers/stubResizeObserver';

// A game's pop-up for the owner (#627): Log a play beside the ✕. Nobody else
// sees it, and nobody else's pop-up asks the log anything.

const AZUL = SHELF.find((g) => g.slug === 'azul')!;
const DECK = SHELF.find((g) => g.slug === 'card-deck')!;

let log: PlayLog = fakeLog();
beforeEach(() => {
  stubResizeObserver();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  log = fakeLog();
});
afterEach(() => {
  vi.useRealTimers();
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

describe('a game’s pop-up, for the owner', () => {
  it('logs a play of the game from the calendar beside the ✕', async () => {
    render(popup(AZUL, true));
    fireEvent.click(screen.getByLabelText('Log a play of Azul', { selector: 'button' }));
    const sheet = await screen.findByRole('dialog', { name: 'Log a play of Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Who played/ }));
    const players = screen.getByRole('dialog', { name: 'Who played' });
    fireEvent.change(within(players).getAllByRole('textbox')[0], { target: { value: 'Jess' } });
    fireEvent.click(within(players).getByRole('checkbox', { name: 'Jess' }));
    fireEvent.click(within(players).getByRole('button', { name: 'Done' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect((log.log as ReturnType<typeof fakeLog>['log']).mock.calls[0][0]).toMatchObject({
      gameId: 'azul',
      part: '',
    });
    expect(screen.queryByRole('dialog', { name: 'Log a play of Azul' })).toBeNull();
  });

  it('logs the game inside a box that the pop-up is turned to', async () => {
    render(popup(DECK, true, 'Hearts'));
    fireEvent.click(screen.getByRole('button', { name: 'Log a play of Hearts' }));
    expect(await screen.findByRole('dialog', { name: 'Log a play of Hearts' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Log a play' }));
    expect(screen.queryByRole('dialog', { name: 'Log a play of Hearts' })).toBeNull();
  });

  it.each([
    ['a co-op game', 'coop', 1],
    ['any other game', 'party', 0],
  ] as const)('asks how it ended for %s on a turned page', async (_what, group, shown) => {
    render(popup({ ...DECK, group }, true, 'Hearts'));
    fireEvent.click(screen.getByRole('button', { name: 'Log a play of Hearts' }));
    const sheet = await screen.findByRole('dialog', { name: 'Log a play of Hearts' });
    expect(within(sheet).queryAllByRole('radio', { name: 'We lost' })).toHaveLength(shown);
  });

  it('asks which game inside a box of games, on the box’s own page', async () => {
    render(popup(DECK, true));
    fireEvent.click(screen.getByRole('button', { name: /^Log a play of/ }));
    const picker = await screen.findByRole('dialog', { name: 'Log a play' });
    expect(within(picker).getByRole('button', { name: 'Hearts' })).toBeInTheDocument();
    expect(within(picker).queryByRole('button', { name: DECK.name })).toBeNull();
    fireEvent.click(within(picker).getByRole('button', { name: 'Hearts' }));
    expect(screen.getByRole('dialog', { name: 'Log a play of Hearts' })).toBeInTheDocument();
  });
});

describe('a game’s pop-up, for anyone else', () => {
  it('has no Log a play, and asks the log nothing', async () => {
    const spy = stubGraphql({});
    render(popup(AZUL, false));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /^Log a play/ })).toBeNull();
    expect(operations(spy)).toEqual([]);
  });
});
