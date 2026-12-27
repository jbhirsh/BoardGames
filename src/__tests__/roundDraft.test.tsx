// The round being typed on the round pads survives a reload, a look at an older round and Undo (#780).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ScoreboardPad from '../components/ScoreboardPad';

const RULES = {
  type: 'scoreboard' as const,
  target: 500,
  targetByCount: null,
  tokens: null,
  rounds: null,
  direction: 'high' as const,
  start: 0,
  negatives: false,
  sources: [],
};
const show = () =>
  render(
    <MemoryRouter>
      <ScoreboardPad slug="uno" rules={RULES} seats={{ min: 2, max: 4 }} ruleLines={() => []} />
    </MemoryRouter>,
  );
const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const addRound = (a: string, b: string, n: number) => {
  type('Player 1', a);
  type('Player 2', b);
  press(`Add round ${n}`);
};
const reload = () => {
  cleanup();
  show();
};

beforeEach(() => {
  localStorage.clear();
  show();
  press('Start');
});
afterEach(cleanup);

describe('the round being typed', () => {
  it('is still there after a reload', () => {
    type('Player 1', '12');
    reload();
    expect(box('Player 1').value).toBe('12');
  });

  it('comes back after an older round is fixed, and after that is cancelled', () => {
    addRound('1', '2', 1);
    type('Player 1', '7');
    press('Fix round 1');
    expect(box('Player 1').value).toBe('1');
    press('Cancel');
    expect(box('Player 1').value).toBe('7');
    press('Fix round 1');
    press('Save');
    expect(box('Player 1').value).toBe('7');
  });

  it('is what a reload during a fix shows, not the round being fixed', () => {
    addRound('1', '2', 1);
    type('Player 1', '7');
    press('Fix round 1');
    reload();
    expect(box('Player 1').value).toBe('7');
    expect(screen.getByRole('button', { name: 'Add round 2' })).toBeInTheDocument();
  });

  it('keeps a round Undo took back through a reload', () => {
    addRound('1', '2', 1);
    press('Undo last round');
    reload();
    expect(box('Player 2').value).toBe('2');
  });

  it('asks before a second Undo throws the taken-back round away', () => {
    addRound('1', '2', 1);
    addRound('3', '4', 2);
    press('Undo last round');
    press('Undo last round');
    const sheet = screen.getByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(box('Player 1').value).toBe('3');
    press('Undo last round');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Replace' }));
    expect(box('Player 1').value).toBe('1');
  });

  it('loads a game saved before the form was kept', () => {
    cleanup();
    localStorage.setItem(
      'gameroom:score:card:uno',
      JSON.stringify({ names: ['A', 'B'], rounds: [[1, 2]], started: true }),
    );
    show();
    expect(box('A').value).toBe('');
  });
});
