import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SheetPad from '../components/SheetPad';
import type { CalculatorJson } from '../data/gameCards';
import { removeLast } from './helpers/removeLast';

// components/SheetPad.tsx: the held categories (Longest Road, Largest Army) and what the pad keeps of them
// beside the game, in `<key>:held`: who holds each, read back, kept for the players still at the table.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;
const SRC = { sources: [{ book: 1, page: 3, quote: 'q' }] };
const SHEET: Sheet = {
  type: 'sheet',
  direction: 'high',
  categories: [
    { id: 'towns', label: 'Towns', rate: null, held: null, ...SRC },
    { id: 'road', label: 'Longest Road', rate: null, held: 2, ...SRC },
    { id: 'army', label: 'Largest Army', rate: null, held: 1, ...SRC },
    { id: 'food', label: 'Unused food', rate: { count: 2, points: 1 }, held: null, ...SRC },
  ],
};
const KEY = 'gameroom:score:card:azul';
const HELD = `${KEY}:held`;

const show = (rules: Partial<Sheet> = {}) =>
  render(
    <MemoryRouter>
      <SheetPad slug="azul" rules={{ ...SHEET, ...rules }} seats={{ min: 2, max: 4 }} ruleLines={() => []} />
    </MemoryRouter>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
const box = (label: string) => screen.getByRole('checkbox', { name: (n) => n.startsWith(label) });
const tick = (label: string) => fireEvent.click(box(label));
const pick = (n: number) =>
  fireEvent.click(within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button')[n]!);
const held = () => JSON.parse(localStorage.getItem(HELD)!) as Record<string, number>;
const results = () => screen.getByRole('region', { name: 'Results' });
const table = () => within(results()).getByRole('table', { name: 'Scores by category' });
const row = (name: string) =>
  within(within(table()).getByRole('rowheader', { name }).closest('tr')!)
    .getAllByRole('cell')
    .map((c) => c.textContent);
const players = (ids: number[], started = true) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({ players: ids.map((id) => ({ id, name: `P${id}`, values: {} })), active: 0, started }),
  );
const total = () => screen.getByText(/ pts$/, { selector: 'span.text-blue' }).textContent;

beforeEach(() => {
  localStorage.clear();
  players([5, 6]);
});
afterEach(() => vi.restoreAllMocks());

describe('a held category’s box', () => {
  it('is a checkbox with its points in words, one point singular, and no number box beside it', () => {
    show();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(box('Longest Road')).not.toBeChecked();
    expect(
      screen.getByText('2 points to whoever holds it; ticking it here takes it from the player who had it'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('1 point to whoever holds it; ticking it here takes it from the player who had it'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('spinbutton').map((s) => s.id.split('-').pop())).toEqual(['towns', 'food']);
    expect(screen.queryByRole('spinbutton', { name: 'Longest Road' })).toBeNull();
  });

  it('says its unit inside a number box: points, or items for a rate', () => {
    show();
    const unitOf = (name: string) =>
      document.getElementById(`${screen.getByRole('spinbutton', { name }).id}-unit`)!.textContent;
    expect(unitOf('Towns')).toBe('pts');
    expect(unitOf('Unused food')).toBe('items');
  });

  it('is kept in `<key>:held` by the id of the player who holds it', () => {
    show();
    expect(held()).toEqual({});
    tick('Longest Road');
    expect(box('Longest Road')).toBeChecked();
    expect(held()).toEqual({ road: 5 });
    tick('Largest Army');
    expect(held()).toEqual({ road: 5, army: 5 });
  });

  it('is let go by unticking, and only that category', () => {
    show();
    tick('Longest Road');
    tick('Largest Army');
    tick('Longest Road');
    expect(box('Longest Road')).not.toBeChecked();
    expect(held()).toEqual({ army: 5 });
  });

  it('moves to the player who ticks it, and shows unticked on the one who had it', () => {
    show();
    tick('Longest Road');
    tick('Largest Army');
    pick(1);
    expect(box('Longest Road')).not.toBeChecked();
    tick('Longest Road');
    expect(held()).toEqual({ army: 5, road: 6 });
    expect(box('Longest Road')).toBeChecked();
    expect(box('Largest Army')).not.toBeChecked();
    pick(0);
    expect(box('Longest Road')).not.toBeChecked();
    expect(box('Largest Army')).toBeChecked();
  });

  it('a player who unticks what another holds changes nothing', () => {
    show();
    tick('Longest Road');
    pick(1);
    tick('Largest Army');
    tick('Largest Army');
    expect(held()).toEqual({ road: 5 });
  });

  it('adds its points to the holder’s total and card, and to nobody else', () => {
    show();
    type('Towns', '3');
    tick('Longest Road');
    expect(total()).toBe('5 pts');
    tick('Largest Army');
    expect(total()).toBe('6 pts');
    expect(screen.getByRole('button', { name: 'P5 6 pts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'P6 0 pts' })).toBeInTheDocument();
    tick('Largest Army');
    expect(total()).toBe('5 pts');
  });
});

describe('the held categories of a saved game', () => {
  it('come back with their holders', () => {
    localStorage.setItem(HELD, JSON.stringify({ road: 6, army: 5 }));
    show();
    expect(box('Largest Army')).toBeChecked();
    expect(box('Longest Road')).not.toBeChecked();
    pick(1);
    expect(box('Longest Road')).toBeChecked();
    expect(held()).toEqual({ road: 6, army: 5 });
  });

  it('are read for the card’s held categories only', () => {
    localStorage.setItem(HELD, JSON.stringify({ towns: 5, food: 5, nothing: 5, road: 5 }));
    show();
    expect(held()).toEqual({ road: 5 });
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['nothing', null],
    ['null', 'null'],
    ['a list', '[5, 6]'],
    ['a number', '7'],
    ['text', '"road"'],
  ])('start with none for %s', (_, text) => {
    if (text !== null) localStorage.setItem(HELD, text);
    show();
    expect(held()).toEqual({});
    expect(box('Longest Road')).not.toBeChecked();
  });

  it('drop a holder that is no number, or no whole one, and keep the others', () => {
    localStorage.setItem(HELD, JSON.stringify({ road: '5', army: 6 }));
    show();
    expect(held()).toEqual({ army: 6 });
    localStorage.setItem(HELD, JSON.stringify({ road: 5.5, army: 5 }));
    show();
    expect(held()).toEqual({ army: 5 });
  });

  it('drop a holder who is not at the table, and keep the rest of what they held', () => {
    localStorage.setItem(HELD, JSON.stringify({ road: 99, army: 6 }));
    show();
    expect(held()).toEqual({ army: 6 });
  });

  it('are not written again when every holder is still at the table', () => {
    localStorage.setItem(HELD, JSON.stringify({ road: 5, army: 6 }));
    const set = vi.spyOn(Storage.prototype, 'setItem');
    show();
    expect(set.mock.calls.filter(([k]) => k === HELD)).toHaveLength(1);
  });
});

describe('a player taken out of the game', () => {
  it('lets go of what they held, and only theirs', () => {
    players([5, 6, 7], false);
    localStorage.setItem(HELD, JSON.stringify({ road: 7, army: 5 }));
    show();
    expect(held()).toEqual({ road: 7, army: 5 });
    removeLast();
    expect(held()).toEqual({ army: 5 });
  });

  it('keeps what the others hold when someone who held nothing leaves', () => {
    players([5, 6, 7], false);
    localStorage.setItem(HELD, JSON.stringify({ road: 5, army: 6 }));
    show();
    removeLast();
    expect(held()).toEqual({ road: 5, army: 6 });
  });

  it('is told of a player added too, who holds nothing', () => {
    show();
    press('New game');
    press('Add player');
    expect(held()).toEqual({});
  });
});

describe('Clear', () => {
  it('lets go of what the player on screen held, and nobody else’s', () => {
    show();
    tick('Longest Road');
    pick(1);
    tick('Largest Army');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press(/^Clear P6/);
    expect(held()).toEqual({ road: 5 });
    expect(box('Largest Army')).not.toBeChecked();
  });

  it('lets go of the first player’s, keeping the second’s', () => {
    show();
    tick('Longest Road');
    pick(1);
    tick('Largest Army');
    pick(0);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press(/^Clear P5/);
    expect(held()).toEqual({ army: 6 });
  });

  it('keeps everything when it is declined', () => {
    show();
    tick('Longest Road');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    press(/^Clear P5/);
    expect(held()).toEqual({ road: 5 });
    expect(box('Longest Road')).toBeChecked();
  });
});

describe('New game', () => {
  it('asks when a player only holds a category, and lets everything go', () => {
    show();
    tick('Longest Road');
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    expect(ask).toHaveBeenCalledWith('Start a new game?');
    expect(held()).toEqual({});
  });

  it('keeps what is held when it is declined', () => {
    show();
    tick('Longest Road');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    press('New game');
    expect(held()).toEqual({ road: 5 });
  });

  it('does not ask when nothing is held or typed', () => {
    show();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('the results with a held category', () => {
  it('shows the points to the holder, 0 to the rest, and adds them to the total and place', () => {
    show();
    tick('Longest Road');
    pick(1);
    tick('Largest Army');
    type('Towns', '1');
    press('See results');
    expect(row('Longest Road')).toEqual(['2', '0']);
    expect(row('Largest Army')).toEqual(['0', '1']);
    expect(row('Towns')).toEqual(['0', '1']);
    expect(row('Total')).toEqual(['2', '2']);
    expect(row('Place')).toEqual(['1st', '1st']);
    expect(screen.getByRole('status')).toHaveTextContent('P5 and P6 win.2 pts');
  });

  it('counts a held category alone as scoring, for a player or for another at the table', () => {
    show();
    tick('Longest Road');
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['1st', '2nd']);
    expect(screen.getByRole('status')).toHaveTextContent('P5 wins.2 pts');
    expect(within(table()).getByRole('columnheader', { name: 'P5' })).toHaveClass('sc-win');
    expect(within(table()).getByRole('columnheader', { name: 'P6' })).not.toHaveClass('sc-win');
  });

  it('counts a category held by the second player alone', () => {
    show();
    pick(1);
    tick('Largest Army');
    press('See results');
    expect(row('Place')).toEqual(['2nd', '1st']);
    expect(screen.getByRole('status')).toHaveTextContent('P6 wins.1 pts');
  });

  it('crowns nobody when nothing is held or typed', () => {
    show();
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['–', '–']);
    expect(row('Longest Road')).toEqual(['0', '0']);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('puts the lowest total first on a sheet where fewer points win', () => {
    show({ direction: 'low' });
    tick('Longest Road');
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['2nd', '1st']);
    expect(screen.getByRole('status')).toHaveTextContent('P6 wins.0 pts');
  });

  it('has a row for every category in the card’s order', () => {
    show();
    pick(1);
    press('See results');
    expect(
      within(table())
        .getAllByRole('rowheader')
        .map((h) => h.textContent),
    ).toEqual(['Towns', 'Longest Road', 'Largest Army', 'Unused food', 'Total', 'Place']);
  });
});
