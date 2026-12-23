import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CategoryPad from '../components/CategoryPad';
import { CATEGORY_GAMES } from '../data/scoreCalculators';
import { TEAM_TEXT } from '../components/timerClasses';
import { removeLast } from './helpers/removeLast';

const sounds = vi.hoisted(() => ({ unlockSound: vi.fn(() => true) }));
vi.mock('../client/tableSound', async (importOriginal) => ({ ...(await importOriginal<object>()), ...sounds }));
const ask = vi.hoisted(() => vi.fn());
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ ask, dialog: null }) }));

const KEY = 'gameroom:score:analyze-me';
const mount = (startCount = 3) =>
  render(
    <MemoryRouter>
      <CategoryPad game="analyze-me" rules={CATEGORY_GAMES['analyze-me']} startCount={startCount} />
    </MemoryRouter>,
  );
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const put = (saved: unknown) => localStorage.setItem(KEY, JSON.stringify(saved));
const no = [false, false, false, false];
const all = [true, true, true, true];
/** Whether each player's row carries the crown. */
const crowned = () =>
  within(screen.getByRole('region', { name: 'Cards won' }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('svg.text-award-fg') !== null);
const startedFresh = () => expect(screen.getByLabelText('Player 1 name')).toHaveValue('');

beforeEach(() => {
  localStorage.clear();
  ask.mockReset();
  sounds.unlockSound.mockClear();
});
afterEach(cleanup);

describe('a saved Analyze Me game', () => {
  it('is picked up as it was written', () => {
    put({ names: ['Ana', 'Ben', 'Cy'], won: [[true, false, false, false], no, no], saved: true });
    mount();
    expect(screen.getByRole('group', { name: 'Ana has 1 of 4 categories' })).toBeInTheDocument();
  });

  it.each([
    ['names that are not a list', { names: 'Ana', won: [no, no, no], saved: true }],
    ['a name that is not text', { names: ['Ana', 7, 'Cy'], won: [no, no, no], saved: true }],
    ['a table of another length than the names', { names: ['A', 'B', 'C', 'D'], won: [no, no, no], saved: true }],
    ['a saved flag that is not true or false', { names: ['A', 'B', 'C'], won: [no, no, no], saved: 'yes' }],
    ['a table that is not one', { names: ['A', 'B', 'C'], won: 'none', saved: true }],
    ['a number', 7],
    ['null', null],
  ])('starts fresh from %s', (_what, saved) => {
    put(saved);
    mount();
    startedFresh();
  });

  it('starts fresh from text that is not JSON', () => {
    localStorage.setItem(KEY, '{nope');
    mount();
    startedFresh();
  });
});

describe('the Analyze Me setup', () => {
  it('shows the Scoring Rules once, under Start', () => {
    mount();
    const rules = screen.getByRole('region', { name: 'Scoring rules' });
    const start = screen.getByRole('button', { name: 'Start' });
    expect(start.compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('takes players away from the end, keeping the first ones and their names', () => {
    mount();
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: 'Ana' } });
    click('Add player');
    click('Add player');
    expect(screen.getByLabelText('Player 5 name')).toBeInTheDocument();
    removeLast();
    expect(screen.queryByLabelText('Player 5 name')).not.toBeInTheDocument();
    removeLast();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
    expect(screen.queryByLabelText('Player 4 name')).not.toBeInTheDocument();
    click('Start');
    expect(screen.getAllByRole('group')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Ana: Play' })).toBeInTheDocument();
  });
});

describe('the Analyze Me setup, kept as it is typed', () => {
  it('keeps the names over a reload after a player was added and taken away', () => {
    const { unmount } = mount();
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: 'Ana' } });
    click('Add player');
    removeLast();
    unmount();
    mount();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
    expect(screen.queryByLabelText('Player 4 name')).not.toBeInTheDocument();
  });
});

describe('the Analyze Me pad in play', () => {
  const play = (names = ['Ana', 'Ben', 'Cy']) => {
    put({ names, won: names.map(() => no), saved: true });
    mount();
  };

  it('calls a player with no name, or only spaces, by their seat', () => {
    play(['  ', '', 'Cy']);
    expect(screen.getByRole('button', { name: 'Player 1: Play' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Player 2: Play' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Player 0: Play' })).not.toBeInTheDocument();
  });

  it('colours each name by its seat, round again after the last colour', () => {
    play(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    const names = within(screen.getByRole('region', { name: 'Cards won' }))
      .getAllByRole('listitem')
      .map((li) => li.querySelector('span')!);
    names.forEach((el, i) => expect(el).toHaveClass(TEAM_TEXT[i % TEAM_TEXT.length]));
    expect(names[6]).toHaveClass(TEAM_TEXT[0]);
    expect(names[6]).not.toHaveClass(TEAM_TEXT[1]);
  });

  it('unlocks the table sound on every tap of a chip', () => {
    play();
    click('Ana: Play');
    expect(sounds.unlockSound).toHaveBeenCalledTimes(1);
  });

  it('crowns the winner only once the game is won, and says wins for one and win for two', () => {
    play();
    for (const c of ['Play', 'Work', 'Social']) click(`Ana: ${c}`);
    expect(crowned()).toEqual([false, false, false]);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    click('Ana: Private');
    expect(crowned()).toEqual([true, false, false]);
    expect(screen.getByRole('status')).toHaveTextContent('Ana wins.');
    for (const c of ['Play', 'Work', 'Social', 'Private']) click(`Ben: ${c}`);
    expect(crowned()).toEqual([true, true, false]);
    expect(screen.getByRole('status')).toHaveTextContent('Ana and Ben win.');
  });

  it('starts over at once when nothing has been marked, asking nothing', () => {
    play();
    click('New game');
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Cards won' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
  });

  it('asks before starting over once any player holds a card, and keeps the game on no', () => {
    put({ names: ['Ana', 'Ben', 'Cy'], won: [no, [false, true, false, false], no], saved: true });
    mount();
    click('New game');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group', { name: 'Ben has 1 of 4 categories' })).toBeInTheDocument();
  });

  it('says the card is cleared, and clears every card but keeps the players', () => {
    put({ names: ['Ana', 'Ben', 'Cy'], won: [all, no, no], saved: true });
    mount();
    click('New game');
    const { title, body, run } = ask.mock.calls[0][0] as { title: string; body: string; run: () => void };
    expect(title).toBe('Start a new game?');
    expect(body).toBe('Every card is cleared. The players stay.');
    act(() => run());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Player 1 name')).toHaveValue('Ana');
  });
});
