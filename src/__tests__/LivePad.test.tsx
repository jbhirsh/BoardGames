import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import LivePad from '../components/LivePad';
import { CATAN, CATAN_CITIES_AND_KNIGHTS, type LiveSpec } from '../data/pads';

// LivePad (Catan's): the seats' colours, pieces, awards, Undo, the dice log and the winner.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const KEY = 'gameroom:score:pad:catan';
const show = (spec: LiveSpec = CATAN, start = true) => {
  const view = render(
    <MemoryRouter>
      <LivePad spec={spec} storageKey={KEY} startCount={3} ruleLines={() => [{ text: 'First to 10.' }]} slug="catan" />
    </MemoryRouter>,
  );
  const button = screen.queryByRole('button', { name: 'Start' });
  if (start && button) fireEvent.click(button);
  return view;
};
const press = (name: string | RegExp | ((label: string) => boolean)) =>
  fireEvent.click(screen.getByRole('button', { name }));
const players = () => within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button');
const rows = () => players().map((b) => b.textContent);
const tray = (name = 'Player 1') => screen.getByRole('region', { name: `${name}’s points` });
const adds =
  (one: string, name = 'Player 1') =>
  (label: string) =>
    label.endsWith(`Add a ${one} for ${name}`);
// The chosen player's own buttons, looked for in their tray: a name for every button on the pad takes longer.
const add = (one: string, name = 'Player 1') =>
  fireEvent.click(within(tray(name)).getByRole('button', { name: adds(one, name) }));
const award = (name: string) => press((label) => label.startsWith(name));
const colours = () =>
  within(screen.getByRole('group', { name: 'Colours' }))
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('LivePad', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('seats the players the game takes, each in a colour of their own', () => {
    show(CATAN, false);
    expect(screen.getByRole('heading', { name: 'Who’s settling?' })).toBeInTheDocument();
    press(/Add player/i);
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /Add player/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Remove/i })[0]);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Jess' } });
    expect(colours()[0]).toBe('JJessBlue, tap to change');
    press((label) => label.includes('Jess'));
    expect(colours()).toEqual([
      'JJessOrange, tap to change',
      'PPlayer 3Blue, tap to change',
      'PPlayer 4White, tap to change',
    ]);
    press('Start');
    expect(rows()).toEqual(['JJess2', 'PPlayer 32', 'PPlayer 42']);
  });

  it('adds, upgrades and undoes for the chosen player', () => {
    show();
    expect(screen.getByRole('button', { name: 'Nothing to undo yet' })).toBeDisabled();
    add('city');
    expect(tray()).toHaveTextContent('3 of 10');
    press('Undo: Player 1 upgraded to a city');
    expect(tray()).toHaveTextContent('2 of 10');
    add('settlement');
    press('Remove a settlement from Player 1');
    add('city');
    press('Remove a city from Player 1');
    expect(tray()).toHaveTextContent('2 of 10');
    fireEvent.click(players()[1]);
    expect(tray('Player 2')).toHaveTextContent('2 of 10');
    press('Undo: Player 1 turned a city back');
    expect(tray()).toHaveTextContent('3 of 10');
    expect(screen.getByRole('button', { name: 'Undo: Player 1 upgraded to a city' })).toBeEnabled();
  });

  it('moves an award from the player who held it', () => {
    show();
    award('Longest Road');
    expect(screen.getByRole('button', { name: /^Longest Road/ })).toHaveTextContent('Held, 2');
    expect(players()[0]).toHaveTextContent('Road');
    fireEvent.click(players()[1]);
    expect(screen.getByRole('button', { name: /^Longest Road/ })).toHaveTextContent('Take from Player 1');
    award('Longest Road');
    expect(screen.getByRole('button', { name: /took Longest Road from Player 1/ })).toBeInTheDocument();
    expect(rows()).toEqual(['PPlayer 12', 'PPlayer 2Road4', 'PPlayer 32']);
    award('Longest Road');
    expect(screen.getByRole('button', { name: /^Longest Road/ })).toHaveTextContent('5+ roads, 2');
    expect(screen.getByRole('button', { name: /Player 2 lost Longest Road/ })).toBeInTheDocument();
  });

  it('crowns the winner', () => {
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'Dice log' }));
    press('Rolled 8');
    fireEvent.click(screen.getByRole('radio', { name: 'Points' }));
    award('Longest Road');
    award('Largest Army');
    for (let i = 0; i < 4; i++) add('card');
    const result = screen.getByRole('region', { name: 'Result' });
    expect(result).toHaveTextContent('Player 1 rules the island');
    expect(result).toHaveTextContent('Crowned in red with 10 points, 8 clear of Player 2');
    expect(screen.getByRole('list', { name: 'Standings' })).toHaveTextContent('4 cards, Road, Army');
    expect(screen.getByText('Number of the night: 8').parentElement).toHaveTextContent('Rolled once out of 1');
  });

  it('undoes the winning point and starts over', () => {
    // Player 1 a point short: two settlements, both awards and three cards.
    const start = { settlements: 2, cities: 0, cards: 0 };
    localStorage.setItem(
      KEY,
      JSON.stringify({
        names: ['Player 1', 'Player 2', 'Player 3'],
        colors: [0, 1, 2],
        game: { hands: [{ ...start, cards: 3 }, start, start], held: { road: 0, army: 0 } },
        rolls: [],
        started: true,
      }),
    );
    show();
    add('card');
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('Player 1 rules the island');
    press('Undo that point');
    expect(tray()).toHaveTextContent('9 of 10');
    expect(players()[0]).toHaveTextContent('1 to go');
    add('card');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    press('Start');
    expect(tray()).toHaveTextContent('2 of 10');
  });

  it('logs the dice and says what they are up to', () => {
    show();
    fireEvent.click(screen.getByRole('radio', { name: 'Dice log' }));
    const talk = () => screen.getByRole('region', { name: 'Dice so far' });
    expect(talk()).toHaveTextContent('Fresh dice');
    press('Rolled 8');
    press('Rolled 7');
    expect(talk()).toHaveTextContent('Seven!');
    press('Rolled 7');
    expect(talk()).toHaveTextContent('7 is on a streak');
    expect(talk()).toHaveTextContent('3 rolls');
    expect(screen.getByRole('img', { name: /7 rolled 2, 8 rolled 1/ })).toBeInTheDocument();
    press('Undo last roll');
    press('Undo last roll');
    expect(talk()).toHaveTextContent('1 roll');
    expect(talk()).toHaveTextContent('The dice are behaving');
  });

  it('keeps the game on the phone, and starts fresh from a save it cannot read', () => {
    const view = show();
    add('city');
    view.unmount();
    const again = show();
    expect(tray()).toHaveTextContent('3 of 10');
    again.unmount();
    localStorage.setItem(KEY, '{');
    show(CATAN, false);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('says why a Cities & Knights metropolis has to wait', () => {
    show(CATAN_CITIES_AND_KNIGHTS);
    add('metropolis');
    expect(tray()).toHaveTextContent('5 of 13');
    expect(tray()).toHaveTextContent('Needs a city');
    expect(screen.getByRole('button', { name: adds('metropolis') })).toBeDisabled();
  });
});
