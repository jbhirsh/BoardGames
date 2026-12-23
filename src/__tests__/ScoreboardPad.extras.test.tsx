import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ScoreboardPad from '../components/ScoreboardPad';
import type { CalculatorJson } from '../data/gameCards';

// components/ScoreboardPad.tsx (#575): what a card can add to the scoreboard: named rounds, who
// went out, and a hand of a set total that one player may take all of.

type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;
const BOARD: Board = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 500,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  sources: [{ book: 1, page: 3, quote: 'q' }],
};
const KEY = 'gameroom:score:card:g';
const PLAYERS = ['A', 'B', 'C'];

const show = (rules: Partial<Board>) => {
  localStorage.setItem(KEY, JSON.stringify({ names: PLAYERS, rounds: [], started: true }));
  return render(
    <MemoryRouter>
      <ScoreboardPad slug="g" rules={{ ...BOARD, ...rules }} seats={{ min: 2, max: 4 }} ruleLines={() => []} />
    </MemoryRouter>,
  );
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
const pick = (group: string, name: string) =>
  fireEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }));
const rounds = () => (JSON.parse(localStorage.getItem(KEY)!) as { rounds: number[][] }).rounds;
const totals = () =>
  within(screen.getByRole('list', { name: 'Standings' }))
    .getAllByRole('listitem')
    .map((l) => within(l).getByLabelText(/: /).getAttribute('aria-label'));

beforeEach(() => localStorage.clear());

describe('a card that names its rounds', () => {
  it('says the name in the heading, the button, the table and Undo', () => {
    show({ roundName: 'Hole' });
    expect(screen.getByRole('heading', { name: 'Hole 1' })).toBeInTheDocument();
    for (const p of PLAYERS) type(p, '1');
    press('Add hole 1');
    expect(screen.getByRole('table', { name: 'Scores by hole' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo last hole' })).toBeInTheDocument();
  });
});

describe('a card that asks who went out', () => {
  it('waits for who, gives them no box, and gives them what the others hold', () => {
    show({ wentOut: true });
    const add = () => screen.getByRole('button', { name: 'Add round 1' });
    expect(add()).toBeDisabled();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    pick('Who went out?', 'B');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
    expect(add()).toBeEnabled();
    expect(screen.queryByText(/pts$/, { selector: 'span.font-semibold' })).toBeNull();
    type('A', '12');
    type('C', '25');
    expect(screen.getByText('+37 pts')).toBeInTheDocument();
    press('Add round 1');
    expect(rounds()).toEqual([[12, -1, 25]]);
    expect(totals()).toEqual(['A: 0', 'B: 37', 'C: 0']);
  });

  it('leaves out of the points so far what was typed for whoever is then picked as out', () => {
    show({ wentOut: true });
    pick('Who went out?', 'B');
    type('A', '5');
    type('C', '25');
    pick('Who went out?', 'A');
    expect(screen.getByText('+25 pts')).toBeInTheDocument();
  });

  it('gives whoever no longer went out an empty box when a round is fixed', () => {
    show({ wentOut: true });
    pick('Who went out?', 'C');
    type('A', '3');
    press('Add round 1');
    press('Fix round 1');
    pick('Who went out?', 'A');
    expect(screen.getByRole('spinbutton', { name: 'C' })).toHaveValue(null);
  });

  it('opens a saved round with who went out picked and their box gone', () => {
    show({ wentOut: true });
    pick('Who went out?', 'C');
    type('A', '3');
    press('Add round 1');
    press('Fix round 1');
    expect(
      within(screen.getByRole('group', { name: 'Who went out?' })).getByRole('button', { name: 'C' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('spinbutton', { name: 'A' })).toHaveValue(3);
    expect(screen.queryByRole('spinbutton', { name: 'C' })).toBeNull();
  });
});

describe('a card whose hands hold a set total', () => {
  const hearts = () => show({ direction: 'low', roundName: 'Hand', handTotal: { points: 26, moon: true } });

  it('says what is left, adds on one box, and warns when the hand does not add up', () => {
    hearts();
    const add = () => screen.getByRole('button', { name: 'Add hand 1' });
    expect(add()).toBeDisabled();
    type('A', '9');
    expect(screen.getByText('17 pts left')).toBeInTheDocument();
    expect(add()).toBeEnabled();
    expect(screen.queryByText(/A hand holds/)).toBeNull();
    type('B', '20');
    expect(screen.getByText('These add up to 29. A hand holds 26.')).toBeInTheDocument();
    expect(screen.queryByText(/pts left/)).toBeNull();
  });

  it('scores a shot moon with no boxes, and opens it again as shot', () => {
    hearts();
    pick('Did anyone shoot the moon?', 'B');
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.getByText('B scores 0 and everyone else 26.')).toBeInTheDocument();
    press('Add hand 1');
    expect(rounds()).toEqual([[26, 0, 26]]);
    press('Fix hand 1');
    expect(
      within(screen.getByRole('group', { name: 'Did anyone shoot the moon?' })).getByRole('button', { name: 'B' }),
    ).toHaveAttribute('aria-pressed', 'true');
    pick('Did anyone shoot the moon?', 'No');
    expect(screen.getByRole('spinbutton', { name: 'A' })).toHaveValue(null);
  });

  it('says what is left only between nothing and the whole hand, on the heading’s right', () => {
    hearts();
    const left = () => screen.queryByText(/pts left/);
    expect(left()).toBeNull();
    expect(screen.getByRole('heading', { name: 'Hand 1' }).parentElement!.children).toHaveLength(1);
    type('A', '0');
    expect(left()).toBeNull();
    type('A', '1');
    expect(left()).toHaveTextContent('25 pts left');
    expect(left()!.tagName).toBe('SPAN');
    expect(left()).toHaveClass('text-text2');
    type('A', '26');
    expect(left()).toBeNull();
  });

  it('scores the first player’s moon too', () => {
    hearts();
    pick('Did anyone shoot the moon?', 'A');
    expect(screen.queryByRole('spinbutton')).toBeNull();
    press('Add hand 1');
    expect(rounds()).toEqual([[0, 26, 26]]);
  });

  it('asks nothing about the moon on a card that has none', () => {
    show({ handTotal: { points: 26, moon: false } });
    expect(screen.queryByRole('group', { name: /moon/ })).toBeNull();
  });
});
