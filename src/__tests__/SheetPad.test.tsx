import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SheetPad from '../components/SheetPad';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { fakeLog, savedPlayers, withPadLog } from './helpers/padLog';

// components/SheetPad.tsx (#517): the Score Calculator of a game whose approved card is a score
// sheet, drawn on its own: a box a category, a rate worked out, and the results sheet.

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
    { id: 'birds', label: 'Birds', rate: null, held: null, ...SRC },
    { id: 'food', label: 'Unused food', rate: { count: 2, points: 1 }, held: null, ...SRC },
  ],
};
const LINES: RuleLine[] = [{ text: 'Most points wins.', page: 3 }];
const KEY = 'gameroom:score:card:azul';

const show = (rules: Partial<Sheet> = {}, lines: RuleLine[] = LINES, seats = { min: 2, max: 4 }) =>
  render(
    <MemoryRouter>
      <SheetPad slug="azul" rules={{ ...SHEET, ...rules }} seats={seats} ruleLines={() => lines} />
    </MemoryRouter>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
const pick = (n: number) =>
  fireEvent.click(within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button')[n]!);
const results = () => screen.getByRole('region', { name: 'Results' });
const table = () => within(results()).getByRole('table', { name: 'Scores by category' });
const row = (name: string) =>
  within(within(table()).getByRole('rowheader', { name }).closest('tr')!)
    .getAllByRole('cell')
    .map((c) => c.textContent);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const save = (players: object[]) => localStorage.setItem(KEY, JSON.stringify({ players, active: 0, started: true }));

describe('a player’s boxes', () => {
  it('has a box a category, and for a rate its note and the points it comes to, locked', () => {
    show();
    press('Start');
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).toBeInTheDocument();
    expect(screen.getByText('2 unused food = 1 pt')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Unused food points: 0 pts, worked out' })).toBeInTheDocument();
    type('Unused food', '5');
    expect(screen.getByRole('img', { name: 'Unused food points: 2 pts, worked out' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Unused food' })).toHaveAttribute(
      'aria-describedby',
      expect.stringMatching(/-food-note$/),
    );
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).not.toHaveAttribute(
      'aria-describedby',
      expect.stringMatching(/-note$/),
    );
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByText('2 pts', { selector: 'span.text-blue' })).toBeInTheDocument();
  });

  it('keeps what is typed to a whole number from 0 to 9999, in the player it was typed for', () => {
    show();
    press('Start');
    type('Birds', '12345');
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).toHaveValue(9999);
    type('Birds', '-3');
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).toHaveValue(0);
    type('Birds', '7');
    pick(1);
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).toHaveValue(null);
    pick(0);
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).toHaveValue(7);
  });
});

describe('the saved game', () => {
  const player = (id: number, values: unknown) => ({ id, name: `P${id}`, values });

  it('comes back as it was left', () => {
    save([player(0, { birds: '5' }), player(1, {})]);
    show();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    expect(screen.getByRole('spinbutton', { name: 'Birds' })).toHaveValue(5);
  });

  it.each([
    ['a number', 5],
    ['text', 'abc'],
    ['nothing', undefined],
    ['null', null],
    ['a value that is no text', { birds: 5 }],
  ])('starts a fresh game when a player’s values are %s', (_name, values) => {
    save([player(0, values), player(1, {})]);
    show();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('New game', () => {
  it('asks only when someone has scored, and not for boxes typed in and emptied again', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    show();
    press('Start');
    press('New game');
    expect(confirm).not.toHaveBeenCalled();
    press('Start');
    type('Birds', '5');
    type('Birds', '');
    press('New game');
    expect(confirm).not.toHaveBeenCalled();
    press('Start');
    type('Birds', '5');
    press('New game');
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
  });
});

describe('the results', () => {
  const finish = (rules: Partial<Sheet> = {}) => {
    show(rules);
    press('Start');
    type('Birds', '10');
    pick(1);
    type('Birds', '20');
    type('Unused food', '4');
    pick(1);
    press('See results');
  };

  it('shows each category’s points for each player, the totals, the places and who won', () => {
    finish();
    expect(row('Birds')).toEqual(['10', '20']);
    expect(row('Unused food')).toEqual(['0', '2']);
    expect(row('Total')).toEqual(['10', '22']);
    expect(row('Place')).toEqual(['2nd', '1st']);
    expect(screen.getByRole('status')).toHaveTextContent('Player 2 wins.22 pts');
    expect(within(table()).getByRole('columnheader', { name: 'Player 2' })).toHaveClass('sc-win');
    expect(within(table()).getByRole('columnheader', { name: 'Player 1' })).not.toHaveClass('sc-win');
  });

  it('puts the lowest total first on a sheet where fewer points win', () => {
    finish({ direction: 'low' });
    expect(row('Place')).toEqual(['1st', '2nd']);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.10 pts');
    expect(within(table()).getByRole('columnheader', { name: 'Player 1' })).toHaveClass('sc-win');
    expect(within(table()).getByRole('columnheader', { name: 'Player 2' })).not.toHaveClass('sc-win');
  });

  it('names the players who tie', () => {
    show();
    press('Start');
    type('Birds', '5');
    pick(1);
    type('Birds', '5');
    press('See results');
    expect(row('Place')).toEqual(['1st', '1st']);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 win.5 pts');
  });

  it('crowns nobody before anyone has scored, and a score of 0 typed is a score', () => {
    show();
    press('Start');
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['–', '–']);
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('.sc-win')).toBeNull();
    pick(0);
    type('Birds', '0');
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['1st', '1st']);
  });

  it('counts a score in the first player alone, though the last is the one who is open', () => {
    show();
    press('Start');
    type('Birds', '3');
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['1st', '2nd']);
  });

  it('counts a box typed in and emptied again as no score', () => {
    show();
    press('Start');
    type('Birds', '5');
    type('Birds', '');
    pick(1);
    press('See results');
    expect(row('Place')).toEqual(['–', '–']);
  });
});

describe('the Scoring Rules', () => {
  it('stay under the pad, and are left out when the card has none', () => {
    const { unmount } = show();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    unmount();
    show({}, []);
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });
});

describe('a held category (Longest Road)', () => {
  const HELD: Sheet = {
    ...SHEET,
    categories: [
      { id: 'towns', label: 'Towns', rate: null, held: null, ...SRC },
      { id: 'road', label: 'Longest Road', rate: null, held: 2, ...SRC },
    ],
  };

  it('gives its points to the player who holds it, and moves them when another player takes it', () => {
    show(HELD);
    press('Start');
    type('Towns', '3');
    fireEvent.click(screen.getByRole('checkbox', { name: /Longest Road/ }));
    press(/^Next/);
    type('Towns', '4');
    fireEvent.click(screen.getByRole('checkbox', { name: /Longest Road/ }));
    press('See results');
    expect(row('Longest Road')).toEqual(['0', '2']);
    expect(
      within(table())
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toContain('6');
  });

  it('is cleared by a new game', () => {
    show(HELD);
    press('Start');
    fireEvent.click(screen.getByRole('checkbox', { name: /Longest Road/ }));
    expect(JSON.parse(localStorage.getItem(`${KEY}:held`)!)).not.toEqual({});
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    pick(1);
    press('See results');
    press('New game');
    expect(JSON.parse(localStorage.getItem(`${KEY}:held`)!)).toEqual({});
  });

  it('drops what a saved game no longer has players for', () => {
    localStorage.setItem(`${KEY}:held`, JSON.stringify({ road: 7 }));
    show(HELD);
    press('Start');
    expect(JSON.parse(localStorage.getItem(`${KEY}:held`)!)).toEqual({});
  });

  it('is let go when its player’s scores are cleared', () => {
    show(HELD);
    press('Start');
    fireEvent.click(screen.getByRole('checkbox', { name: /Longest Road/ }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press(/^Clear Player 1/);
    expect(JSON.parse(localStorage.getItem(`${KEY}:held`)!)).toEqual({});
  });
});

describe('the play log (#627)', () => {
  it('saves the results sheet’s winner with each total, and an edit when a score changes', () => {
    const log = fakeLog();
    render(
      withPadLog(
        <MemoryRouter>
          <SheetPad slug="azul" rules={SHEET} seats={{ min: 2, max: 4 }} ruleLines={() => LINES} />
        </MemoryRouter>,
        log,
      ),
    );
    press('Start');
    type('Birds', '10');
    pick(1);
    type('Birds', '20');
    press('See results');
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 10, won: false },
        { name: 'Player 2', score: 20, won: true },
      ],
    ]);
    pick(0);
    type('Birds', '30');
    pick(1);
    press('See results');
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.edit.mock.calls.at(-1)?.[0]).toMatchObject({
      id: log.log.mock.calls[0][0].id,
      players: [
        { name: 'Player 1', score: 30, won: true },
        { name: 'Player 2', score: 20, won: false },
      ],
    });
  });
});

describe('the Scoring Rules of a sheet pad whose rules change with the count', () => {
  const lines = (players: number) => [{ text: `Rules for ${players}.`, page: 1 }];
  it.each([
    ['the fewest it seats, before enough names are in', { min: 3, max: 5 }, 'Rules for 3.'],
    ['the most it seats, for a game of one', { min: 1, max: 1 }, 'Rules for 1.'],
    ['the two a new game starts with', { min: 2, max: 4 }, 'Rules for 2.'],
  ])('are for %s', (_, seats, text) => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <SheetPad slug="azul" rules={SHEET} seats={seats} ruleLines={lines} />
      </MemoryRouter>,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
