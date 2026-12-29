import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { AuthContext } from '../context/authContextValue';
import { PlayLogContext } from '../context/playLogValue';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { press } from './helpers/buttons';
import { fakeLog, savedPlayers } from './helpers/padLog';
import { fill, showResults } from './helpers/scoreSheet';
import { startPad } from './helpers/startPad';

// Score page saves to the owner's play log (#627): owner only, collection
// games, with shown players, totals, winners.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));
vi.mock('../client/tableSound', () => ({ playFanfare: vi.fn(), unlockSound: vi.fn(), playEnd: vi.fn() }));

let log = fakeLog();
beforeEach(() => {
  localStorage.clear();
  log = fakeLog();
});
afterEach(() => vi.restoreAllMocks());

/** The score page at `path`, for the owner (`admin`) or a visitor, the collection `shelf`. */
function Page({ path, admin, shelf = SHELF }: { path: string; admin: boolean; shelf?: typeof SHELF }): ReactNode {
  return (
    <AuthContext.Provider value={{ admin, loaded: true, refresh: async () => {} }}>
      <PlayLogContext.Provider value={log}>
        <CollectionFixture collection={shelf}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>
      </PlayLogContext.Provider>
    </AuthContext.Provider>
  );
}
function renderPage(
  path: string,
  { admin = true, start = true, shelf }: { admin?: boolean; start?: boolean; shelf?: typeof SHELF } = {},
) {
  const result = render(<Page path={path} admin={admin} shelf={shelf} />);
  if (start) startPad();
  return result;
}

/** The ids of each play `log` saved, in order. */
const savedIds = () => log.log.mock.calls.map(([play]) => play.id);

const click = (name: string | RegExp) => press(document, name);
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name, { selector: 'input' }), { target: { value } });
const typeNames = (names: string[]) =>
  names.forEach((n, i) => fireEvent.change(screen.getByLabelText(`Player ${i + 1} name`), { target: { value: n } }));

/** Hearts for three, its fourth hand Ana's 26 more, which ends it. */
const heartsOver = () =>
  localStorage.setItem(
    'gameroom:score:card:card-deck.hearts',
    JSON.stringify({ names: ['Ana', 'Ben', 'Cy'], rounds: Array.from({ length: 4 }, () => [26, 0, 0]), started: true }),
  );

describe('who the score page saves for', () => {
  it('saves a collection game’s result for the owner, by its game and part', () => {
    heartsOver();
    renderPage('/score/card-deck/hearts');
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.log.mock.calls[0][0]).toMatchObject({
      gameId: 'card-deck',
      part: 'hearts',
      players: [
        { name: 'Ana', score: 104, won: false },
        { name: 'Ben', score: 0, won: true },
        { name: 'Cy', score: 0, won: true },
      ],
    });
  });

  it('saves nothing for a visitor', () => {
    heartsOver();
    renderPage('/score/card-deck/hearts', { admin: false });
    expect(screen.getByRole('status')).toHaveTextContent('Ben and Cy tie for the win.');
    expect(log.log).not.toHaveBeenCalled();
  });

  it('saves nothing for a game not in the collection', () => {
    heartsOver();
    renderPage('/score/card-deck/hearts', { shelf: SHELF.filter((g) => g.slug === 'azul') });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(log.log).not.toHaveBeenCalled();
  });

  it('saves a game in the collection, however few it holds', () => {
    heartsOver();
    renderPage('/score/card-deck/hearts', { shelf: SHELF.filter((g) => g.slug === 'card-deck') });
    expect(log.log).toHaveBeenCalledTimes(1);
  });

  it('saves the result showing once the session says she’s the owner', () => {
    heartsOver();
    const { rerender } = renderPage('/score/card-deck/hearts', { admin: false });
    expect(log.log).not.toHaveBeenCalled();
    rerender(<Page path="/score/card-deck/hearts" admin />);
    expect(log.log).toHaveBeenCalledTimes(1);
  });

  it('starts a new play after New game', () => {
    heartsOver();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage('/score/card-deck/hearts');
    click('New game');
    click('Start');
    // One hand of 104 ends it, as four of 26 would.
    type('Ana', '104');
    type('Ben', '0');
    type('Cy', '0');
    click('Add hand 1');
    expect(log.log).toHaveBeenCalledTimes(2);
    expect(log.log.mock.calls[1][0].id).not.toBe(log.log.mock.calls[0][0].id);
  });
});

describe('New game on each kind of pad', () => {
  beforeEach(() => vi.spyOn(window, 'confirm').mockReturnValue(true));

  it('Ticket to Ride starts a new play', () => {
    const players = ['1', ''].map((route, id) => ({ id, name: `Player ${id + 1}`, values: { 'route-3': route } }));
    localStorage.setItem('gameroom:score:pad:ticket-to-ride', JSON.stringify({ players, started: true }));
    renderPage('/score/ticket-to-ride');
    showResults();
    expect(savedIds()).toHaveLength(1);
    click('New game');
    startPad();
    fill('3-train routes', '1');
    showResults();
    expect(new Set(savedIds()).size).toBe(2);
    expect(log.edit).not.toHaveBeenCalled();
  });

  it('Love Letter starts a new play', () => {
    renderPage('/score/love-letter', { start: false });
    typeNames(['Dana', 'Sam']);
    click('Start');
    click('Set Dana to 6 tokens');
    click('New game');
    startPad();
    click('Set Dana to 6 tokens');
    expect(new Set(savedIds()).size).toBe(2);
  });

  it('Analyze Me starts a new play', () => {
    renderPage('/score/analyze-me', { start: false });
    typeNames(['Ana', 'Ben', 'Cy']);
    click('Start');
    const win = () => ['Play', 'Work', 'Social', 'Private'].forEach((c) => click(`Ana: ${c}`));
    win();
    click('New game');
    startPad();
    win();
    expect(new Set(savedIds()).size).toBe(2);
  });

  it('Taboo starts a new play', () => {
    renderPage('/score/taboo', { start: false });
    click('Fewer turns');
    click('Fewer turns');
    click('Start');
    const play = () => {
      click('More Guessed');
      click(/^End (turn|the game)/);
      click(/^End (turn|the game)/);
    };
    play();
    click('New game');
    click('Start');
    play();
    expect(new Set(savedIds()).size).toBe(2);
  });
});

describe('what each pad saves', () => {
  it('7 Wonders: each player’s total', () => {
    renderPage('/score/7-wonders');
    fill('Military', '3');
    showResults();
    expect(savedPlayers(log)[0]?.map((p) => p.score)).toEqual([3, 0]);
  });

  it('Ticket to Ride: each player’s total, the leader the winner', () => {
    renderPage('/score/ticket-to-ride');
    fill('3-train routes', '1');
    showResults();
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 4, won: true },
        { name: 'Player 2', score: 0, won: false },
      ],
    ]);
  });

  it('Dominion: each player’s victory points', () => {
    renderPage('/score/dominion');
    fill('Provinces', '1');
    showResults();
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 6, won: true },
        { name: 'Player 2', score: 0, won: false },
      ],
    ]);
  });

  it('Spades: each partner with the partnership’s total', () => {
    localStorage.setItem(
      'gameroom:score:card:card-deck.spades',
      JSON.stringify({
        names: ['Ana', 'Ben', 'Cy', 'Dee'],
        rounds: Array.from({ length: 4 }, () => ({
          hand: {},
          seats: [7, 3, 6, 3].map((bid, i) => ({ bid, tricks: [7, 0, 6, 0][i] })),
        })),
        started: true,
      }),
    );
    renderPage('/score/card-deck/spades');
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Ana', score: 520, won: true },
        { name: 'Cy', score: 520, won: true },
        { name: 'Ben', score: -240, won: false },
        { name: 'Dee', score: -240, won: false },
      ],
    ]);
  });

  it('Love Letter: each player’s tokens', () => {
    renderPage('/score/love-letter', { start: false });
    typeNames(['Dana', 'Sam']);
    click('Start');
    click('Set Dana to 6 tokens');
    click('Set Sam to 1 token');
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Dana', score: 6, won: true },
        { name: 'Sam', score: 0, won: false },
      ],
    ]);
    expect(log.edit.mock.calls.at(-1)?.[0].players).toEqual([
      { name: 'Dana', score: 6, won: true },
      { name: 'Sam', score: 1, won: false },
    ]);
  });

  it('Analyze Me: the categories each player has a card from', () => {
    renderPage('/score/analyze-me', { start: false });
    typeNames(['Ana', 'Ben', 'Cy']);
    click('Start');
    click('Ben: Play');
    for (const c of ['Play', 'Work', 'Social', 'Private']) click(`Ana: ${c}`);
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Ana', score: 4, won: true },
        { name: 'Ben', score: 1, won: false },
        { name: 'Cy', score: 0, won: false },
      ],
    ]);
  });

  it('Taboo: each team’s score, the winner', () => {
    renderPage('/score/taboo', { start: false });
    fireEvent.change(screen.getByLabelText('Team 1 name'), { target: { value: 'Owls' } });
    click('Fewer turns');
    click('Fewer turns');
    click('Start');
    for (let i = 0; i < 3; i++) click('More Guessed');
    click(/^End (turn|the game)/);
    click(/^End (turn|the game)/);
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Owls', score: 3, won: true },
        { name: 'Team 2', score: 0, won: false },
      ],
    ]);
  });

  it('Poetry for two: both players share the rating, and both are its winners', () => {
    renderPage('/score/poetry-for-neanderthals', { start: false });
    fireEvent.click(screen.getByRole('switch', { name: 'Two players' }));
    click('Fewer turns');
    click('Fewer turns');
    click('Start');
    for (let i = 0; i < 7; i++) click('More 3-point phrase');
    click(/^End (turn|the game)/);
    click('End the game');
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 21, won: true },
        { name: 'Player 2', score: 0, won: true },
      ],
    ]);
  });
});
