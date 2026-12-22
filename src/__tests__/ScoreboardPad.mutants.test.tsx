import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ScoreboardPad from '../components/ScoreboardPad';
import type { CalculatorJson } from '../data/gameCards';

// components/ScoreboardPad.tsx: the starting count of players, a target for each count and the hearts look
// (Love Letter's tokens), pinned by what the pad draws and keeps.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;
const BOARD: Board = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 10,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  sources: [{ book: 1, page: 3, quote: 'q' }],
};
const KEY = 'gameroom:score:card:azul';
const HEART: Partial<Board> = {
  tokens: 'heart',
  target: null,
  targetByCount: [
    { players: 2, target: 6 },
    { players: 3, target: 5 },
  ],
};

const show = (rules: Partial<Board> = {}, seats = { min: 2, max: 3 }, startCount?: number) =>
  render(
    <MemoryRouter>
      <ScoreboardPad
        slug="azul"
        rules={{ ...BOARD, ...rules }}
        seats={seats}
        startCount={startCount}
        ruleLines={() => [{ text: 'First to win.', page: 3 }]}
      />
    </MemoryRouter>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const saved = () => JSON.parse(localStorage.getItem(KEY)!) as { names: string[]; rounds: number[][]; started: boolean };
const names = () => screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value);
const group = (who: string) => screen.getByRole('group', { name: (n) => n.startsWith(`${who} has`) });
const hearts = (who: string) => within(group(who)).getAllByRole('button');
const filled = (who: string) => hearts(who).filter((b) => b.getAttribute('aria-pressed') === 'true').length;
const crowns = () => document.querySelectorAll('section[aria-label="Standings"] svg.text-award-fg').length;
const tap = (who: string, n: number) => press(`Set ${who} to ${n} ${n === 1 ? 'token' : 'tokens'}`);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the players a new game starts with', () => {
  it('is the fewest the game takes when no count is given', () => {
    show({}, { min: 3, max: 5 });
    expect(names()).toEqual(['Player 1', 'Player 2', 'Player 3']);
  });
  it('is the count given, and a saved game keeps its own', () => {
    show({}, { min: 2, max: 5 }, 4);
    expect(names()).toEqual(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
    expect(saved()).toEqual({ names: names(), rounds: [], started: false });
  });
  it('is the saved game’s own, not the count, once there is one', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['A', 'B'], rounds: [], started: false }));
    show({}, { min: 2, max: 5 }, 4);
    expect(names()).toEqual(['A', 'B']);
  });
});

describe('a target for each count of players', () => {
  const rules = { target: 99, targetByCount: [{ players: 3, target: 4 }] };
  it('ends the game for three players at their count’s target', () => {
    show(rules, { min: 2, max: 4 }, 3);
    press('Start');
    for (const [n, v] of [
      ['Player 1', '3'],
      ['Player 2', '0'],
      ['Player 3', '0'],
    ] as const)
      fireEvent.change(screen.getByRole('spinbutton', { name: n }), { target: { value: v } });
    press('Add round 1');
    expect(screen.queryByRole('status')).toBeNull();
    for (const [n, v] of [
      ['Player 1', '1'],
      ['Player 2', '0'],
      ['Player 3', '0'],
    ] as const)
      fireEvent.change(screen.getByRole('spinbutton', { name: n }), { target: { value: v } });
    press('Add round 2');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.4 pts');
  });
  it('uses the card’s one target for another count', () => {
    show(rules, { min: 2, max: 4 }, 2);
    press('Start');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 1' }), { target: { value: '50' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: '0' } });
    press('Add round 1');
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('who wins', () => {
  const play = (a: string, b: string) => {
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 1' }), { target: { value: a } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: b } });
    press(/^Add round/);
  };
  it('names one winner with the total and its unit', () => {
    show();
    press('Start');
    play('12', '3');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.12 pts');
  });
  it('names the players who tie', () => {
    show();
    press('Start');
    play('12', '12');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 tie for the win.12 pts');
  });
  it('names a winner by what was typed, and a blank name as Player n', () => {
    show();
    fireEvent.change(screen.getAllByRole('textbox')[1]!, { target: { value: ' ' } });
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: ' Ann ' } });
    press('Start');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Ann' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: '11' } });
    press(/^Add round/);
    expect(screen.getByRole('status')).toHaveTextContent('Player 2 wins.11 pts');
  });
  it('crowns the winners in the standings, and nobody before the end', () => {
    show();
    press('Start');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(0);
    play('4', '2');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(0);
    play('8', '2');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(1);
    expect(screen.getAllByRole('listitem')[0]!.firstElementChild).toHaveClass('sc-win');
  });
  it('shows a winning total below zero with a true minus', () => {
    show({ negatives: true, rounds: 1, target: null });
    press('Start');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 1' }), { target: { value: '-3' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: '-8' } });
    press(/^Add round/);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.\u22123 pts');
  });
  it('draws rounds, never hearts, for a card without the hearts look', () => {
    show({ ...HEART, tokens: null });
    press('Start');
    expect(screen.queryByRole('group', { name: /tokens$/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Round 1' })).toBeInTheDocument();
  });
});

describe('the hearts look', () => {
  const start = (rules: Partial<Board> = HEART, seats = { min: 2, max: 3 }, count?: number) => {
    show(rules, seats, count);
    press('Start');
  };

  it('is a row of hearts a player, as many as the target for those players, none filled', () => {
    start();
    expect(group('Player 1')).toHaveAccessibleName('Player 1 has 0 of 6 tokens');
    expect(hearts('Player 1')).toHaveLength(6);
    expect(hearts('Player 2')).toHaveLength(6);
    expect(filled('Player 1')).toBe(0);
    expect(hearts('Player 1')[0]).toHaveAccessibleName('Set Player 1 to 1 token');
    expect(hearts('Player 1')[1]).toHaveAccessibleName('Set Player 1 to 2 tokens');
  });

  it('draws the target for three players when there are three', () => {
    start(HEART, { min: 2, max: 3 }, 3);
    expect(group('Player 3')).toHaveAccessibleName('Player 3 has 0 of 5 tokens');
    expect(hearts('Player 3')).toHaveLength(5);
  });

  it('is drawn for a target of 20, not for one of 21', () => {
    start({ ...HEART, targetByCount: [{ players: 2, target: 20 }] });
    expect(hearts('Player 1')).toHaveLength(20);
  });

  it('is not drawn for a target of 21, but as rounds', () => {
    start({ ...HEART, targetByCount: [{ players: 2, target: 21 }] });
    expect(screen.queryByRole('group', { name: /tokens$/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Round 1' })).toBeInTheDocument();
  });

  it('is not drawn where the card has a set number of rounds', () => {
    start({ ...HEART, rounds: 3 });
    expect(screen.queryByRole('group', { name: /tokens$/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Round 1' })).toBeInTheDocument();
  });

  it('is drawn for the card’s one target when it has no count for these players', () => {
    start({ ...HEART, target: 4, targetByCount: [{ players: 3, target: 5 }] });
    expect(hearts('Player 1')).toHaveLength(4);
  });

  it('is not drawn with no target for these players', () => {
    start({ ...HEART, targetByCount: [{ players: 3, target: 5 }] });
    expect(screen.queryByRole('group', { name: /tokens$/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeInTheDocument();
  });

  it('has no round form, table or Add, and keeps the rules under it', () => {
    start();
    expect(screen.queryByRole('heading', { name: /Round/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add round/ })).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    tap('Player 1', 2);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('fills the heart tapped and every one before it, and keeps each tap as a round of its own', () => {
    start();
    tap('Player 1', 2);
    expect(filled('Player 1')).toBe(2);
    expect(group('Player 1')).toHaveAccessibleName('Player 1 has 2 of 6 tokens');
    tap('Player 2', 3);
    expect(filled('Player 2')).toBe(3);
    expect(filled('Player 1')).toBe(2);
    expect(saved().rounds).toEqual([
      [2, 0],
      [0, 3],
    ]);
    tap('Player 1', 5);
    expect(saved().rounds).toEqual([
      [2, 0],
      [0, 3],
      [3, 0],
    ]);
    tap('Player 1', 4);
    expect(saved().rounds.at(-1)).toEqual([-1, 0]);
    expect(filled('Player 1')).toBe(4);
  });

  it('takes the last filled heart off when it is tapped again', () => {
    start();
    tap('Player 1', 3);
    tap('Player 1', 3);
    expect(filled('Player 1')).toBe(2);
    tap('Player 1', 1);
    tap('Player 1', 1);
    expect(filled('Player 1')).toBe(0);
  });

  it('shows no winner until a player has every heart, then crowns them and names them', () => {
    start();
    tap('Player 2', 5);
    expect(crowns()).toBe(0);
    expect(screen.queryByRole('status')).toBeNull();
    tap('Player 2', 6);
    expect(crowns()).toBe(1);
    expect(screen.getByRole('status')).toHaveTextContent('Player 2 wins.6 tokens');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(0);
  });

  it('names both players when each has every heart', () => {
    start();
    tap('Player 1', 6);
    tap('Player 2', 6);
    expect(crowns()).toBe(2);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 tie for the win.6 tokens');
  });

  it('names the player who has every heart, not the one in front', () => {
    start();
    tap('Player 2', 1);
    tap('Player 1', 1);
    tap('Player 1', 6);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.6 tokens');
  });

  it('takes a tap back with Undo, which is named so and gone with no tap', () => {
    start();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    tap('Player 1', 3);
    expect(screen.queryByRole('button', { name: 'Undo last round' })).toBeNull();
    press('Undo');
    expect(filled('Player 1')).toBe(0);
    expect(saved().rounds).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('takes the winning tap back, and the banner goes', () => {
    start();
    tap('Player 1', 6);
    expect(screen.getByRole('status')).toBeInTheDocument();
    press('Undo');
    expect(screen.queryByRole('status')).toBeNull();
    expect(crowns()).toBe(0);
    expect(filled('Player 1')).toBe(0);
  });

  it('starts again with New game, asking first', () => {
    start();
    tap('Player 1', 2);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    expect(ask).toHaveBeenCalledWith('Start a new game?');
    expect(saved().rounds).toEqual([]);
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });

  it('comes back from a saved game with its hearts filled', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        names: ['Ann', 'Bo'],
        rounds: [
          [2, 0],
          [0, 4],
          [1, 0],
        ],
        started: true,
      }),
    );
    show(HEART);
    expect(group('Ann')).toHaveAccessibleName('Ann has 3 of 6 tokens');
    expect(filled('Ann')).toBe(3);
    expect(filled('Bo')).toBe(4);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });
});

describe('Undo with rounds', () => {
  it('is named for the round and takes it back into the form', () => {
    show();
    press('Start');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 1' }), { target: { value: '4' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: '3' } });
    press('Add round 1');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    press('Undo last round');
    expect(screen.getByRole('spinbutton', { name: 'Player 1' })).toHaveValue(4);
  });
});
