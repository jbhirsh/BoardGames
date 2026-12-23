import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { ItemFilterContext, type ItemFilter } from '../context/filterContextValue';
import { readCards } from '../data/gameCards';
import { CollectionFixture } from './helpers/GamesFixture';

// components/ScoreCalculatorPage.tsx: which pad a stored card opens, and the seats and the starting count
// each is given, seen through the page as a visitor opens it.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const SRC = { sources: [{ book: 1, page: 3, quote: 'first to 15 points wins the game' }] };
const COUNT_KEY = 'gameroom:setup:azul:players';
const setup = (counts: number[]) => ({
  gameId: 'azul',
  kind: 'setup',
  body: JSON.stringify({
    counts,
    levels: false,
    lines: [{ id: 'a', text: ['Deal.'], counts: null, level: null, starts: false, ...SRC }],
  }),
});
const scoring = {
  gameId: 'azul',
  kind: 'scoring',
  body: JSON.stringify({ rules: [{ id: 'end', text: 'First to **15** wins', outcome: 'win', ...SRC }] }),
};
const calc = (body: object) => ({ gameId: 'azul', kind: 'calculator', body: JSON.stringify(body) });
const board = {
  type: 'scoreboard',
  target: 10,
  targetByCount: null,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  tokens: null,
  ...SRC,
};
const sheet = {
  type: 'sheet',
  direction: 'high',
  categories: [{ id: 'a', label: 'Birds', rate: null, held: null, ...SRC }],
};
const categories = { type: 'categories', categories: ['Play', 'Work'], minPlayers: 3, maxPlayers: 5, ...SRC };
const hands = (over: object = {}) => ({
  type: 'hands',
  sides: ['Reds', 'Blues'],
  seats: null,
  inputs: [{ id: 'won', kind: 'pick', label: 'Who won the hand?', per: 'hand', min: 0, max: 1 }],
  rules: [
    {
      id: 'win',
      for: 'hand',
      when: [],
      give: [{ to: { pick: 'won' }, points: 1 }],
      counters: [],
      sources: [],
    },
  ],
  counters: [],
  target: 2,
  rounds: null,
  direction: 'high',
  ...SRC,
  ...over,
});

const open = (rows: ReturnType<typeof calc>[], filter: number | null = null) => {
  const page = (
    <CollectionFixture cards={readCards(rows)}>
      <MemoryRouter initialEntries={['/score/azul']}>
        <Routes>
          <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>
  );
  if (filter === null) return render(page);
  const value = { players: filter, duration: null, exactMins: null, lit: new Set() } as unknown as ItemFilter;
  return render(<ItemFilterContext.Provider value={value}>{page}</ItemFilterContext.Provider>);
};
/** Between two pages in one test: the game in progress goes, the setup card's count stays. */
const forgetGame = () => {
  for (const k of Object.keys(localStorage)) if (k !== COUNT_KEY) localStorage.removeItem(k);
};
const names = () => screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the scoreboard’s starting count', () => {
  it('is the setup card’s saved count, kept within its counts', () => {
    localStorage.setItem(COUNT_KEY, '4');
    open([setup([2, 3, 5]), calc(board)]);
    expect(names()).toEqual(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
  });

  it('is kept to the most the setup card seats, and to the fewest', () => {
    localStorage.setItem(COUNT_KEY, '9');
    const { unmount } = open([setup([2, 3, 4]), calc(board)]);
    expect(names()).toHaveLength(4);
    unmount();
    forgetGame();
    localStorage.setItem(COUNT_KEY, '1');
    open([setup([2, 3, 4]), calc(board)]);
    expect(names()).toHaveLength(2);
  });

  it('is the player filter’s count first', () => {
    localStorage.setItem(COUNT_KEY, '4');
    open([setup([2, 3, 4, 5]), calc(board)], 3);
    expect(names()).toHaveLength(3);
  });

  it('is the fewest with nothing saved, and two with no setup card at all', () => {
    const { unmount } = open([setup([3, 4]), calc(board)]);
    expect(names()).toHaveLength(3);
    unmount();
    forgetGame();
    open([calc(board)]);
    expect(names()).toHaveLength(2);
  });

  it('may grow to the most the setup card seats, and no further', () => {
    open([setup([2, 3]), calc(board)]);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(names()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
  });
});

describe('a score sheet', () => {
  it('seats the setup card’s counts, and carries the card’s rule lines', () => {
    open([setup([2, 3]), scoring, calc(sheet)]);
    expect(names()).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
  });

  it('seats two to six where there is no setup card', () => {
    open([calc(sheet)]);
    expect(names()).toHaveLength(2);
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(names()).toHaveLength(6);
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });
});

describe('a categories card', () => {
  it('starts with its own fewest players, not the setup card’s', () => {
    open([setup([2, 3, 4, 5, 6]), scoring, calc(categories)]);
    expect(names()).toHaveLength(3);
  });

  it('starts with the saved count within its own seats', () => {
    localStorage.setItem(COUNT_KEY, '4');
    const { unmount } = open([setup([2]), calc(categories)]);
    expect(names()).toHaveLength(4);
    unmount();
    forgetGame();
    localStorage.setItem(COUNT_KEY, '2');
    open([calc(categories)]);
    expect(names()).toHaveLength(3);
  });

  it('is kept as the game, with its categories as the buttons and the card’s rule lines', () => {
    open([scoring, calc(categories)]);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getAllByRole('button', { name: /^Player 1: / })).toHaveLength(2);
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Player 1: Play/ }));
    expect(JSON.parse(localStorage.getItem('gameroom:score:azul')!)).toMatchObject({
      won: [
        [true, false],
        [false, false],
        [false, false],
      ],
    });
  });
});

describe('a hands card', () => {
  it('opens the hands pad, with the sides as the card names them and the game kept under its key', () => {
    open([scoring, calc(hands())]);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add hand 1' }));
    const table = within(screen.getByRole('table'));
    expect(table.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Hand', 'Reds', 'Blues']);
    expect(JSON.parse(localStorage.getItem('gameroom:score:card:azul')!)).toEqual({
      names: ['Reds', 'Blues'],
      rounds: [{ hand: { won: 0 }, seats: [] }],
      started: true,
    });
  });

  it('asks for the players of a card with seats, as many as it has, whatever the setup card says', () => {
    localStorage.setItem(COUNT_KEY, '6');
    open([
      setup([2, 3, 4, 5, 6]),
      calc(
        hands({
          seats: [
            [1, 3],
            [2, 4],
          ],
        }),
      ),
    ]);
    expect(names()).toHaveLength(4);
  });

  it('draws none of the other pads', () => {
    open([calc(hands())]);
    expect(screen.getByRole('region', { name: 'Partnerships' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Players' })).toBeNull();
  });
});

describe('the other cards draw no hands pad', () => {
  it.each([
    ['a scoreboard', board],
    ['a sheet', sheet],
    ['a categories card', categories],
  ])('%s', (_, body) => {
    open([calc(body)]);
    expect(screen.queryByRole('heading', { name: 'Hand 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('a scoring rule’s chip', () => {
  it('is left off for a source in a book the game’s page does not hold', () => {
    const far = {
      gameId: 'azul',
      kind: 'scoring',
      body: JSON.stringify({
        rules: [
          {
            id: 'end',
            text: 'Most points wins',
            outcome: 'win',
            sources: [{ book: 9, page: 7, quote: 'most points wins the game' }],
          },
        ],
      }),
    };
    open([far, calc({ type: 'none', why: 'It has no points to add up.', sources: [] })]);
    expect(screen.getByText(/Most points wins/)).toBeInTheDocument();
    expect(screen.queryByText(/p\.7/)).not.toBeInTheDocument();
  });
});
