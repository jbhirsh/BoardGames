import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import LivePad from '../components/LivePad';
import { CATAN, CATAN_CITIES_AND_KNIGHTS, type LiveSpec } from '../data/pads';
import { press as pressIn, buttonsIn } from './helpers/buttons';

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
const press = (name: string | RegExp | ((label: string) => boolean)) => pressIn(document, name);
const players = () => within(screen.getByLabelText('Players', { selector: 'ul, ol' })).getAllByRole('button');
const rows = () => players().map((b) => b.textContent);
const tray = (name = 'Player 1') => screen.getByLabelText(`${name}’s points`, { selector: 'section' });
const adds =
  (one: string, name = 'Player 1') =>
  (label: string) =>
    label.endsWith(`Add a ${one} for ${name}`);
const add = (one: string, name = 'Player 1') => pressIn(tray(name), adds(one, name));
const award = (name: string) => press((label) => label.startsWith(name));
const colours = () =>
  within(screen.getByLabelText('Colours', { selector: '[role="group"]' }))
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('LivePad', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('seats the players the game takes', () => {
    show(CATAN, false);
    expect(screen.getByText('Who’s settling?', { selector: 'h1, h2, h3, h4' })).toBeInTheDocument();
    press(/Add player/i);
    expect(document.querySelectorAll('input:not([type]), input[type="text"]')).toHaveLength(4);
    expect(buttonsIn(document, /Add player/i)).toEqual([]);
    fireEvent.click(buttonsIn(document, /Remove/i)[0]!);
    expect(document.querySelectorAll('input:not([type]), input[type="text"]')).toHaveLength(3);
    // Those left keep their colours.
    expect(colours()).toEqual([
      'PPlayer 2Blue, tap to change',
      'PPlayer 3Orange, tap to change',
      'PPlayer 4White, tap to change',
    ]);
    press('Start');
    expect(rows()).toEqual(['PPlayer 22', 'PPlayer 32', 'PPlayer 42']);
  });

  it('gives each player a colour of their own', () => {
    show(CATAN, false);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Jess' } });
    expect(colours()[0]).toBe('JJessRed, tap to change');
    press((label) => label.includes('Jess'));
    expect(colours()).toEqual([
      'JJessBlue, tap to change',
      'PPlayer 2Red, tap to change',
      'PPlayer 3Orange, tap to change',
    ]);
    press('Start');
    expect(rows()).toEqual(['JJess2', 'PPlayer 22', 'PPlayer 32']);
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
    const result = screen.getByLabelText('Result', { selector: 'section' });
    expect(result).toHaveTextContent('Player 1 rules the island');
    expect(result).toHaveTextContent('Crowned in red with 10 points, 8 clear of Player 2');
    expect(screen.getByLabelText('Standings', { selector: 'ul, ol' })).toHaveTextContent('4 cards, Road, Army');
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
