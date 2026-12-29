import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SheetPad from '../components/SheetPad';
import type { CalculatorJson } from '../data/gameCards';
import { cells, fill, rowNames, showResults, totals, winners } from './helpers/scoreSheet';
import { startPad } from './helpers/startPad';

// An approved score sheet card (#517) on the one pad: its rows, rates, held boxes and saved game.
// The pad itself is in EndPad.test.tsx.

type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;
const SRC = { sources: [{ book: 1, page: 3, quote: 'q' }] };
const SHEET: Sheet = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'birds', label: 'Birds', rate: null, held: null, ...SRC },
    { id: 'road', label: 'Longest Road', rate: null, held: 2, ...SRC },
    { id: 'food', label: 'Unused food', rate: { count: 2, points: 1 }, held: null, ...SRC },
  ],
};

const show = (rules: Partial<Sheet> = {}, part?: string) => {
  render(
    <MemoryRouter>
      <SheetPad
        slug="azul"
        part={part}
        rules={{ ...SHEET, ...rules }}
        seats={{ min: 2, max: 4 }}
        ruleLines={() => [{ text: 'Most points wins.', page: 3 }]}
      />
    </MemoryRouter>,
  );
  startPad();
};

beforeEach(() => localStorage.clear());

describe('a stored score sheet', () => {
  it('has the card’s Scoring Rules under it', () => {
    show();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toHaveTextContent('Most points wins.');
  });

  it('has a row a category in the card’s order, each scored as the card says', () => {
    show();
    expect(rowNames()).toEqual(['Birds', 'Longest Road', 'Unused food']);
    fill('Birds', '10');
    fill('Unused food', '5');
    fill('Longest Road', '+2', 'Player 2');
    expect(cells('Unused food')).toEqual(['2', '']);
    expect(cells('Longest Road')).toEqual(['', '2']);
    expect(totals()).toEqual(['12', '2']);
  });

  it('is won by the most points where the card says so', () => {
    show();
    fill('Birds', '10');
    fill('Birds', '2', 'Player 2');
    showResults();
    expect(winners()).toEqual(['Player 1']);
  });

  it('is won by the fewest points where the card says so', () => {
    show({ direction: 'low' });
    fill('Birds', '10');
    fill('Birds', '20', 'Player 2');
    showResults();
    expect(winners()).toEqual(['Player 1']);
  });

  it('keeps its game under the card’s key, a deck’s game under its own', () => {
    show();
    expect(localStorage.getItem('gameroom:score:card:azul')).not.toBeNull();
    show({}, 'hearts');
    expect(localStorage.getItem('gameroom:score:card:azul.hearts')).not.toBeNull();
  });
});
