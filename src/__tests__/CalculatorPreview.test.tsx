import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CalculatorPreview from '../components/CalculatorPreview';
import type { PlayableCalculator } from '../data/gameCards';

// The live preview in the review sheet (#517): the real pad for the card's type, played in memory.

const sounds = vi.hoisted(() => ({ playEnd: vi.fn(), playFanfare: vi.fn(), unlockSound: vi.fn(() => true) }));
vi.mock('../client/tableSound', () => sounds);

// The team pad as it is, beside a record of the rules it was handed.
const teams = vi.hoisted(() => ({ rules: vi.fn() }));
vi.mock('../components/TeamPad', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/TeamPad')>();
  const Real = real.default;
  return {
    ...real,
    default: (props: ComponentProps<typeof Real>) => {
      teams.rules(props.stored?.rules);
      return <Real {...props} />;
    },
  };
});

const SRC = { book: 1, page: 4, quote: 'q' };
const BOARD: PlayableCalculator = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 15,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  source: SRC,
};
const SHEET: PlayableCalculator = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'eggs', label: 'Eggs', rate: { count: 1, points: 1 }, held: null, ...SRC },
    { id: 'bonus', label: 'Bonus', rate: null, held: null, ...SRC },
  ],
};
const TEAMS: PlayableCalculator = {
  type: 'teams',
  unit: 'points',
  turns: 3,
  turnsLabel: 'Turns each',
  kinds: [
    { id: 'points', label: 'Points', note: '1 point each', points: 1, to: 'self', book: null, page: null, quote: null },
  ],
  names: null,
  bands: null,
  twoPlayer: null,
  target: null,
  turnSeconds: 45,
  source: SRC,
};

const show = (card: PlayableCalculator) =>
  render(
    <MemoryRouter>
      <CalculatorPreview card={card} name="Azul" />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('CalculatorPreview', () => {
  it('is a group of its own, holding the pad, with no scroll box of its own', () => {
    show(BOARD);
    const box = screen.getByRole('group', { name: 'Live preview' });
    expect(box).toHaveClass('rounded-control');
    expect(within(box).getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('starts a scoreboard with two sample players and takes a round in memory', () => {
    show(BOARD);
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Player 1');
    expect(screen.getByRole('textbox', { name: 'Player 2 name' })).toHaveValue('Player 2');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const boxes = screen.getAllByRole('spinbutton');
    fireEvent.change(boxes[0], { target: { value: '7' } });
    fireEvent.change(boxes[1], { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add round 1' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  it('draws the score sheet with a box for each category, the rate worked out beside it', () => {
    show(SHEET);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.change(screen.getByLabelText(/^Eggs/, { selector: 'input' }), { target: { value: '5' } });
    expect(screen.getByRole('img', { name: 'Eggs points: 5 pts, worked out' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Bonus/)).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  it('plays two teams without a sound, without Scoring Rules of its own, and saves nothing', () => {
    show(TEAMS);
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start the timer' }));
    fireEvent.click(screen.getByRole('button', { name: /^End turn/ }));
    expect(sounds.unlockSound).not.toHaveBeenCalled();
    expect(sounds.playEnd).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('hands the team pad no rules of its own, for the review sheet shows them', () => {
    show(TEAMS);
    expect(teams.rules).toHaveBeenCalledWith([]);
  });

  it('ignores the game saved for the page, and leaves it as it was', () => {
    const saved = JSON.stringify({ names: ['Ava', 'Ben'], rounds: [[1, 2]], started: true });
    localStorage.setItem('gameroom:score:card:preview', saved);
    show(BOARD);
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Player 1');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(localStorage.getItem('gameroom:score:card:preview')).toBe(saved);
  });

  it('keeps one memory for the pad as it re-renders', () => {
    const { rerender } = show(BOARD);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    rerender(
      <MemoryRouter>
        <CalculatorPreview card={BOARD} name="Azul" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });
});
