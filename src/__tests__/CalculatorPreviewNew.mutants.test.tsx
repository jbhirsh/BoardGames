import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CalculatorPreview from '../components/CalculatorPreview';
import type { PlayableCalculator } from '../data/gameCards';
import { EUCHRE, SPADES } from './helpers/handCards';

// components/CalculatorPreview.tsx (#517, #575): a hands card and a categories card drawn live in the
// review sheet, as the pad for each plays them, in memory.

vi.mock('../client/tableSound', () => ({ playEnd: vi.fn(), playFanfare: vi.fn(), unlockSound: vi.fn(() => true) }));

const CATEGORIES: PlayableCalculator = {
  type: 'categories',
  categories: ['Play', 'Work', 'Social'],
  minPlayers: 3,
  maxPlayers: 5,
  sources: [{ book: 1, page: 2, quote: 'q' }],
};
const BOARD: PlayableCalculator = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  sources: [{ book: 1, page: 2, quote: 'q' }],
};

const show = (card: PlayableCalculator, name = 'Euchre') =>
  render(
    <MemoryRouter>
      <CalculatorPreview card={card} name={name} />
    </MemoryRouter>,
  );
const live = () => screen.getByRole('group', { name: 'Live preview' });

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('CalculatorPreview, a hands card', () => {
  it('draws the hands pad, its partnerships then its first hand, with no Scoring Rules of its own', () => {
    show(EUCHRE);
    expect(within(live()).getByRole('region', { name: 'Partnerships' })).toBeInTheDocument();
    fireEvent.click(within(live()).getByRole('button', { name: 'Start' }));
    expect(within(live()).getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
    expect(within(live()).getByRole('button', { name: 'Team 1' })).toBeInTheDocument();
    expect(within(live()).getByRole('button', { name: 'Team 2' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Player 1 name' })).not.toBeInTheDocument();
  });

  it('plays a hand in memory, and saves nothing', () => {
    show(EUCHRE);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(screen.getByRole('button', { name: 'Team 1' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Tricks they took' }), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add hand 1/ }));
    expect(
      within(screen.getByRole('list', { name: 'Standings' }))
        .getAllByRole('listitem')
        .map((l) => l.textContent),
    ).toEqual([expect.stringContaining('1'), expect.stringContaining('0')]);
    expect(localStorage.length).toBe(0);
  });

  it('asks for the four players of a game with seats first, as the pad does', () => {
    show(SPADES, 'Spades');
    for (const n of [1, 2, 3, 4])
      expect(within(live()).getByRole('textbox', { name: `Player ${n} name` })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Player 5 name' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hand 1' })).not.toBeInTheDocument();
  });

  it('draws neither the categories pad nor the scoreboard', () => {
    show(EUCHRE);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.queryByRole('button', { name: /^Start the timer/ })).not.toBeInTheDocument();
  });
});

describe('CalculatorPreview, a categories card', () => {
  it('draws the category pad with the card’s fewest players, each with a name box', () => {
    show(CATEGORIES, 'Analyze Me');
    expect(within(live()).getByRole('textbox', { name: 'Player 1 name' })).toBeInTheDocument();
    expect(within(live()).getByRole('textbox', { name: 'Player 2 name' })).toBeInTheDocument();
    expect(within(live()).getByRole('textbox', { name: 'Player 3 name' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Player 4 name' })).not.toBeInTheDocument();
  });

  it('plays a card won', () => {
    show(CATEGORIES, 'Analyze Me');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 3 categories' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Player 1: Work' }));
    expect(screen.getByRole('group', { name: 'Player 1 has 1 of 3 categories' })).toBeInTheDocument();
  });

  it('takes a won game for each of the card’s categories to the end', () => {
    show(CATEGORIES, 'Analyze Me');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    for (const c of ['Play', 'Work', 'Social']) fireEvent.click(screen.getByRole('button', { name: `Player 2: ${c}` }));
    expect(screen.getByText('Player 2 wins.')).toBeInTheDocument();
  });
});

describe('CalculatorPreview, other cards', () => {
  it('draws no categories or hands pad for a scoreboard', () => {
    show(BOARD);
    expect(within(live()).getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Player 1');
    expect(screen.queryByRole('heading', { name: 'Hand 1' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.queryByRole('group', { name: /categories$/ })).not.toBeInTheDocument();
  });
});
