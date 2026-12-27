// The count a score pad starts with, and the seats it offers (#780).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { readCards } from '../data/gameCards';
import { usePadPlayers } from '../hooks/usePadPlayers';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import type { Game } from '../data/types';

const SRC = { sources: [{ book: 1, page: 1, quote: 'q' }] };
const BOARD = {
  type: 'scoreboard',
  target: 100,
  targetByCount: null,
  tokens: null,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  ...SRC,
};
const SHEET = {
  type: 'sheet',
  direction: 'high',
  categories: [{ id: 'a', label: 'Coins', rate: null, held: null, ...SRC }],
};
const setupCard = (counts: number[]) => ({
  counts,
  levels: false,
  lines: [{ id: 'a', text: ['Deal'], counts: null, level: null, starts: false, ...SRC }],
});
type Card = [gameId: string, kind: 'setup' | 'calculator', body: unknown];
const showIn = (collection: Game[], at: string, ...cards: Card[]) =>
  render(
    <CollectionFixture
      collection={collection}
      cards={readCards(cards.map(([gameId, kind, body]) => ({ gameId, kind, body: JSON.stringify(body) })))}
    >
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/score/:slug/:part?" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
const show = (at: string, ...cards: Card[]) => showIn(SHELF, at, ...cards);
const names = () => screen.queryAllByRole('textbox').length + screen.queryAllByRole('combobox').length;
const addAll = () => {
  for (;;) {
    const add = screen.queryByRole('button', { name: 'Add player' });
    if (!add) return names();
    fireEvent.click(add);
  }
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('a part of a game', () => {
  const hearts: Card[] = [
    ['card-deck.hearts', 'calculator', BOARD],
    ['card-deck.hearts', 'setup', setupCard([3, 4, 5])],
  ];

  it('starts with the count its own setup card last used', () => {
    localStorage.setItem('gameroom:setup:card-deck.hearts:players', '5');
    show('/score/card-deck/hearts', ...hearts);
    expect(names()).toBe(5);
  });

  it('starts with the count picked for it in the deck', () => {
    localStorage.setItem('gameroom:players:card-deck.hearts', '{"players":4,"part":null}');
    localStorage.setItem('gameroom:setup:card-deck.hearts:players', '5');
    show('/score/card-deck/hearts', ...hearts);
    expect(names()).toBe(4);
  });
});

describe('a pad opened before the games answer is in', () => {
  it('takes the count picked in the deck once the answer names the part', () => {
    localStorage.setItem('gameroom:players:card-deck.hearts', '{"players":4,"part":null}');
    const { result, rerender } = renderHook(
      (deck: string | undefined) => usePadPlayers('card-deck.hearts', { min: 2, max: 6 }, deck),
      { initialProps: undefined as string | undefined },
    );
    rerender('card-deck.hearts');
    expect(result.current).toBe(4);
    expect(localStorage.getItem('gameroom:players:card-deck.hearts')).toContain('4');
  });
});

describe('a game with an extension', () => {
  // Risk given one: the sample games' only extension is Catan's, whose pads are written in code.
  const risk = SHELF.find((g) => g.slug === 'risk')!;
  const added = { ...risk, slug: '5-6-players', name: '5-6 Players', short: '', yt: '', kind: 'extension' as const };
  const collection: Game[] = SHELF.map((g) => (g === risk ? { ...g, subgames: [added] } : g));
  const cards: Card[] = [
    ['risk', 'calculator', BOARD],
    ['risk', 'setup', setupCard([3, 4])],
    ['risk.5-6-players', 'setup', setupCard([5, 6])],
  ];
  const open = () => showIn(collection, '/score/risk', ...cards);

  it('seats the extension’s players on the game’s own pad', () => {
    open();
    expect(addAll()).toBe(6);
  });

  it('starts with the count the game’s page last used', () => {
    localStorage.setItem('gameroom:setup:risk:players', '5');
    open();
    expect(names()).toBe(5);
  });
});

describe('a score sheet', () => {
  const sheet: Card[] = [
    ['wingspan', 'calculator', SHEET],
    ['wingspan', 'setup', setupCard([3, 4, 5])],
  ];

  it('starts with the fewest the game seats, and keeps them over a reload', () => {
    show('/score/wingspan', ...sheet);
    expect(names()).toBe(3);
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Ann' } });
    cleanup();
    show('/score/wingspan', ...sheet);
    expect(screen.getByDisplayValue('Ann')).toBeInTheDocument();
  });

  it('starts with the last count used on a pad the app describes itself', () => {
    localStorage.setItem('gameroom:setup:7-wonders:players', '5');
    show('/score/7-wonders');
    expect(names()).toBe(5);
  });

  it('starts with the count the setup card last used', () => {
    localStorage.setItem('gameroom:setup:wingspan:players', '4');
    show('/score/wingspan', ...sheet);
    expect(names()).toBe(4);
  });
});
