import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import { readCards } from '../data/gameCards';
import { CollectionFixture } from './helpers/GamesFixture';
import { showResults } from './helpers/startPad';

// The Score Calculators drawn from a game's approved cards (#517), through the page as a visitor opens it.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const SRC = { book: 1, page: 3, quote: 'first to 15 points wins the game' };
const calculator = (body: object, scoring = true) =>
  readCards([
    { gameId: 'azul', kind: 'calculator', body: JSON.stringify(body) },
    ...(scoring
      ? [
          {
            gameId: 'azul',
            kind: 'scoring',
            body: JSON.stringify({ rules: [{ id: 'end', text: 'First to **15** wins', end: true, ...SRC }] }),
          },
        ]
      : []),
  ]);

function renderCard(cards: ReturnType<typeof calculator>, at = '/score/azul') {
  return render(
    <CollectionFixture cards={cards}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/score/:slug" element={<ScoreCalculatorPage />} />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
}
const field = (name: string | RegExp) => screen.getByRole('spinbutton', { name });
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('a scoreboard from a stored card', () => {
  const board = {
    type: 'scoreboard',
    target: 10,
    rounds: null,
    direction: 'high',
    start: 0,
    negatives: false,
    source: SRC,
  };

  it('asks only for names, then Start, with the rules under them', () => {
    renderCard(calculator(board));
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('adds rounds into totals and names the winner at the target', () => {
    renderCard(calculator(board));
    press('Start');
    type('Player 1', '4');
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeDisabled();
    type('Player 2', '3');
    press('Add round 1');
    type('Player 1', '7');
    type('Player 2', '2');
    press('Add round 2');
    const table = within(screen.getByRole('table'));
    expect(table.getAllByRole('row').at(-1)).toHaveTextContent('Total115');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.');
    expect(screen.queryByRole('button', { name: /^Add round/ })).not.toBeInTheDocument();
  });

  it('takes a round back, and offers a minus only where the card allows below zero', () => {
    renderCard(calculator({ ...board, negatives: true }));
    press('Start');
    expect(screen.getAllByRole('button', { name: /Switch .* sign/ })).toHaveLength(2);
    type('Player 1', '4');
    type('Player 2', '3');
    press('Add round 1');
    press('Undo last round');
    expect(field('Player 1')).toHaveValue(4);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('has no minus on a card that does not allow it', () => {
    renderCard(calculator(board));
    press('Start');
    expect(screen.queryByRole('button', { name: /Switch .* sign/ })).not.toBeInTheDocument();
  });
});

describe('a score sheet from a stored card', () => {
  const sheet = {
    type: 'sheet',
    direction: 'high',
    categories: [
      { id: 'birds', label: 'Birds', rate: null, ...SRC },
      { id: 'food', label: 'Unused food', rate: { count: 2, points: 1 }, ...SRC },
    ],
  };

  it('works a rate out in a locked box and totals the categories', () => {
    renderCard(calculator(sheet));
    press('Start');
    type('Birds', '34');
    type('Unused food', '5');
    expect(screen.getByRole('img', { name: 'Unused food points: 2 pts, worked out' })).toBeInTheDocument();
    expect(screen.getByText('2 unused food = 1 pt')).toBeInTheDocument();
    expect(screen.getByText('36 pts')).toBeInTheDocument();
    // A locked box is no field to type in.
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
  });

  const second = () => fireEvent.click(within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button')[1]);
  const results = () => screen.getByRole('region', { name: 'Results' });

  it('shows each player a place and a row for each category, the highest total first', () => {
    renderCard(calculator(sheet));
    press('Start');
    type('Birds', '10');
    second();
    type('Birds', '20');
    type('Unused food', '4');
    showResults();
    expect(results()).toHaveTextContent('1st');
    expect(results()).toHaveTextContent('2nd');
    expect(within(results()).getAllByRole('row').length).toBeGreaterThanOrEqual(3);
    expect(results()).toHaveTextContent('22');
  });

  it('puts the lowest total first on a sheet where fewer points win', () => {
    renderCard(calculator({ ...sheet, direction: 'low' }));
    press('Start');
    type('Birds', '10');
    second();
    type('Birds', '20');
    showResults();
    const rows = within(results()).getAllByRole('row');
    expect(rows.some((row) => row.textContent?.includes('1st'))).toBe(true);
    expect(results().textContent!.indexOf('1st')).toBeLessThan(results().textContent!.indexOf('2nd'));
  });

  it('shows no places before anything is scored', () => {
    renderCard(calculator(sheet));
    press('Start');
    showResults();
    expect(results()).not.toHaveTextContent('1st');
  });

  it('starts over when the saved game is not a list of players with text boxes', () => {
    localStorage.setItem(
      'gameroom:score:card:azul',
      JSON.stringify({ players: [{ id: 1, name: 'A', values: { birds: 7 } }], active: 0 }),
    );
    renderCard(calculator(sheet));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('a calculator that is a note, not a pad', () => {
  it('says why there is none, with the rules, on the game’s score address', () => {
    renderCard(calculator({ type: 'none', why: 'A co-op: you win or lose together.', source: null }));
    expect(screen.queryByRole('heading', { name: 'No score calculator' })).not.toBeInTheDocument();
    expect(screen.getByText('A co-op: you win or lose together.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('says what a custom calculator needs, with a link to open an issue for it', () => {
    renderCard(calculator({ type: 'needs-custom', reason: 'Sets are scored each round.', source: SRC }));
    expect(screen.getByText('Sets are scored each round.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open issue/ });
    expect(link.getAttribute('href')).toContain('https://github.com/jbhirsh/BoardGames/issues/new?');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('is not found for a game with no card at all', () => {
    renderCard(calculator({ type: 'none', why: 'No score.', source: null }, false), '/score/risk');
    expect(screen.getByRole('heading', { level: 1, name: 'No score calculator' })).toBeInTheDocument();
  });
});
