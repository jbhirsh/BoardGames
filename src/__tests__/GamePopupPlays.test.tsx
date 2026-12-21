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

// A game's pop-up for the owner (#627): Log a play beside the ✕, and the
// line that says when it was last played and opens her log on its plays.
// Nobody else sees either, and nobody else's pop-up asks the log anything.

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

const lastPlays = (playedOn: string, count: number) => () => ({
  lastPlays: [
    { gameId: 'catan', playedOn: '2026-12-21', count: 9 },
    { gameId: 'azul', playedOn, count },
  ],
});

describe('a game’s pop-up, for the owner', () => {
  it('says when the game was last played and how often, and opens its plays in the log', async () => {
    stubGraphql({ LastPlays: lastPlays('2026-12-16', 3) });
    render(popup(AZUL, true));
    const line = await screen.findByRole('link', { name: 'Played 5 days ago · 3 plays' });
    expect(line).toHaveAttribute('href', '/plays?game=azul');
    expect(line.querySelectorAll('svg')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Log a play of Azul' }).querySelector('svg')).not.toBeNull();
    fireEvent.click(line);
    expect(screen.getByRole('heading', { name: 'The log' })).toBeInTheDocument();
  });

  it('has no line for a game never played', async () => {
    const spy = stubGraphql({ LastPlays: lastPlays('2026-12-16', 3) });
    render(
      popup(
        SHELF.find((g) => g.slug === '7-wonders')!,
        true,
      ),
    );
    await act(async () => {});
    expect(operations(spy).map((o) => o.operationName)).toEqual(['LastPlays']);
    expect(screen.queryByRole('link', { name: /^Played/ })).toBeNull();
  });

  it('asks again as the queue moves, so a play logged from here shows', async () => {
    let count = 1;
    stubGraphql({ LastPlays: () => lastPlays('2026-12-21', count)() });
    const { rerender } = render(popup(AZUL, true));
    expect(await screen.findByRole('link', { name: 'Played today · 1 play' })).toBeInTheDocument();
    count = 2;
    log = { ...log, waiting: 1 };
    rerender(popup(AZUL, true));
    expect(await screen.findByRole('link', { name: 'Played today · 2 plays' })).toBeInTheDocument();
  });

  it('logs a play of the game from the calendar beside the ✕', () => {
    stubGraphql({ LastPlays: lastPlays('2026-12-16', 3) });
    render(popup(AZUL, true));
    fireEvent.click(screen.getByRole('button', { name: 'Log a play of Azul' }));
    const sheet = screen.getByRole('dialog', { name: 'Log a play of Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Players/ }));
    const players = screen.getByRole('dialog', { name: 'Players' });
    fireEvent.change(within(players).getAllByRole('textbox')[0], { target: { value: 'Jess' } });
    fireEvent.click(within(players).getByRole('button', { name: 'Done' }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^Winner/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Jess' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect((log.log as ReturnType<typeof fakeLog>['log']).mock.calls[0][0]).toMatchObject({
      gameId: 'azul',
      part: '',
    });
    expect(screen.queryByRole('dialog', { name: 'Log a play of Azul' })).toBeNull();
  });

  it('logs the game inside a box that the pop-up is turned to', () => {
    stubGraphql({ LastPlays: () => ({ lastPlays: [] }) });
    render(popup(DECK, true, 'Hearts'));
    fireEvent.click(screen.getByRole('button', { name: 'Log a play of Hearts' }));
    expect(screen.getByRole('dialog', { name: 'Log a play of Hearts' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Log a play' }));
    expect(screen.queryByRole('dialog', { name: 'Log a play of Hearts' })).toBeNull();
  });

  it('asks which game inside a box of games, on the box’s own page', () => {
    stubGraphql({ LastPlays: () => ({ lastPlays: [] }) });
    render(popup(DECK, true));
    fireEvent.click(screen.getByRole('button', { name: /^Log a play of/ }));
    const picker = screen.getByRole('dialog', { name: 'Log a play' });
    expect(within(picker).getByRole('button', { name: 'Hearts' })).toBeInTheDocument();
    expect(within(picker).queryByRole('button', { name: DECK.name })).toBeNull();
    fireEvent.click(within(picker).getByRole('button', { name: 'Hearts' }));
    expect(screen.getByRole('dialog', { name: 'Log a play of Hearts' })).toBeInTheDocument();
  });
});

describe('a game’s pop-up, for anyone else', () => {
  it('has neither Log a play nor the line, and asks the log nothing', async () => {
    const spy = stubGraphql({ LastPlays: lastPlays('2026-12-16', 3) });
    render(popup(AZUL, false));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /^Log a play/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Played/ })).toBeNull();
    expect(operations(spy)).toEqual([]);
  });
});
