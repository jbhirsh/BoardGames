import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import RoundScorePad from '../components/RoundScorePad';
import { mountPad } from './helpers/startPad';
import { TEAM_TEXT } from '../components/timerClasses';
import type { CardGameId } from '../data/scoreCalculators';
import { removeLast, removeButtons } from './helpers/removeLast';

// The pads ask through useConfirm (a sheet); these tests are about what each pad asks and does with the answer, so the sheet is answered by window.confirm's spy. The sheet itself is ConfirmSheet.test.tsx's.
vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

// The pad's own behaviour, mounted on its own (ScoreCalculatorPage's tests
// reach it through the router, scorePads.test.tsx through each game's flow).

const KEY = (game: CardGameId) => `gameroom:score:${game}`;
const seed = (game: CardGameId, names: string[], rounds: unknown[]) =>
  localStorage.setItem(KEY(game), JSON.stringify({ names, rounds }));
const saved = (game: CardGameId) =>
  JSON.parse(localStorage.getItem(KEY(game))!) as { names: string[]; rounds: unknown[]; started: boolean };

const box = (name: string | RegExp) => screen.getByRole('spinbutton', { name }) as HTMLInputElement;
const type = (name: string | RegExp, value: string) => fireEvent.change(box(name), { target: { value } });
const press = (name: string | RegExp, scope?: HTMLElement) =>
  fireEvent.click((scope ? within(scope) : screen).getByRole('button', { name }));
const group = (name: string) => screen.getByRole('group', { name });
const pressed = (name: string, scope: HTMLElement) =>
  within(scope).getByRole('button', { name }).getAttribute('aria-pressed');
const live = () => document.querySelector('[aria-live="polite"]')!.textContent;
const heading = () => screen.getByRole('heading', { level: 2 }).textContent;
const status = () => within(standings()).getByRole('status').textContent;
const standings = () => screen.getByRole('region', { name: 'Standings' });
const setup = { start: false };

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('RoundScorePad: opening a round to fix loads it back into the form', () => {
  it('Uno: the one who went out is pressed and the others hold their points, the winner own box empty', () => {
    seed('uno', ['Ana', 'Ben', 'Cy'], [{ game: 'uno', out: 0, hands: [0, 30, 10] }]);
    mountPad(<RoundScorePad game="uno" />);
    press('Fix round 1');
    expect(live()).toBe('Editing round 1.');
    expect(heading()).toBe('Fix round 1');
    const who = group('Who went out?');
    expect(pressed('Ana', who)).toBe('true');
    expect(pressed('Ben', who)).toBe('false');
    expect(pressed('Cy', who)).toBe('false');
    expect(screen.queryByRole('spinbutton', { name: 'Ana' })).not.toBeInTheDocument();
    expect(box('Ben').value).toBe('30');
    expect(box('Cy').value).toBe('10');
    // Ana went out, so her own box was empty: it stays empty when she isn't the one out.
    press('Ben', who);
    expect(box('Ana').value).toBe('');
    expect(box('Cy').value).toBe('10');
  });

  it("Uno and Rummy each say how their cards count, and Rummy's isn't Uno's", () => {
    const { unmount } = mountPad(<RoundScorePad game="uno" />);
    press('Player 1', group('Who went out?'));
    expect(screen.getByText(/^Points left in each hand:/).textContent).toBe(
      'Points left in each hand: number cards their face value, Draw Two, Reverse and Skip 20, Wilds 50.',
    );
    unmount();
    mountPad(<RoundScorePad game="rummy" />);
    press('Player 1', group('Who went out?'));
    expect(screen.getByText(/^Points left in each hand:/).textContent).toBe(
      'Points left in each hand: face cards 10, aces 1, the rest their face value.',
    );
  });

  it('Uno: nothing to enter until someone has gone out, and the pad is not the other games', () => {
    mountPad(<RoundScorePad game="uno" />);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Points left in each hand/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Did anyone shoot the moon?' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Who chose trump?' })).not.toBeInTheDocument();
  });

  it("Hearts: a hand's points come back in each box, and a moon shot opens with its player pressed", () => {
    seed(
      'hearts',
      ['Ana', 'Ben', 'Cy'],
      [
        { game: 'hearts', moon: null, taken: [10, 6, 10] },
        { game: 'hearts', moon: 1, taken: [0, 0, 0] },
      ],
    );
    mountPad(<RoundScorePad game="hearts" />);
    press('Fix hand 1');
    expect([box('Ana').value, box('Ben').value, box('Cy').value]).toEqual(['10', '6', '10']);
    const moon = group('Did anyone shoot the moon?');
    expect(pressed('No', moon)).toBe('true');
    expect(pressed('Ana', moon)).toBe('false');
    press('Cancel');
    press('Fix hand 2');
    expect(pressed('No', group('Did anyone shoot the moon?'))).toBe('false');
    expect(pressed('Ben', group('Did anyone shoot the moon?'))).toBe('true');
    expect(screen.getByText('Ben scores 0 and everyone else 26.')).toBeInTheDocument();
    // Its boxes were never typed: they come back empty, not as the zeros the round stored.
    press('No', group('Did anyone shoot the moon?'));
    expect([box('Ana').value, box('Ben').value, box('Cy').value]).toEqual(['', '', '']);
    expect(pressed('No', group('Did anyone shoot the moon?'))).toBe('true');
    expect(pressed('Ana', group('Did anyone shoot the moon?'))).toBe('false');
  });

  it("Golf: each hole's score comes back, minus included", () => {
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, -2] }]);
    mountPad(<RoundScorePad game="golf" />);
    press('Fix hole 1');
    expect(heading()).toBe('Fix hole 1');
    expect([box('Ana').value, box('Ben').value]).toEqual(['3', '-2']);
  });

  it("Spades: each player's bid and tricks come back", () => {
    seed('spades', ['Ana', 'Ben', 'Cy', 'Di'], [{ game: 'spades', bids: [3, 2, 4, 1], tricks: [4, 3, 3, 3] }]);
    mountPad(<RoundScorePad game="spades" />);
    press('Fix hand 1');
    expect(['Ana', 'Ben', 'Cy', 'Di'].map((n) => box(`${n} bid`).value)).toEqual(['3', '2', '4', '1']);
    expect(['Ana', 'Ben', 'Cy', 'Di'].map((n) => box(`${n} tricks`).value)).toEqual(['4', '3', '3', '3']);
  });

  it('Euchre: who chose trump, their tricks and the going alone come back', () => {
    seed('euchre', ['Us', 'Them'], [{ game: 'euchre', makers: 1, tricks: 4, alone: true }]);
    mountPad(<RoundScorePad game="euchre" />);
    press('Fix hand 1');
    expect(pressed('Them', group('Who chose trump?'))).toBe('true');
    expect(pressed('Us', group('Who chose trump?'))).toBe('false');
    expect(pressed('4', group('Tricks they took'))).toBe('true');
    expect(pressed('3', group('Tricks they took'))).toBe('false');
    expect(screen.getByRole('checkbox', { name: 'One of them went alone' })).toBeChecked();
  });
});

describe('RoundScorePad: what a round is saved as', () => {
  it('Uno stores the one out with a zero hand, whatever was typed for them first', () => {
    mountPad(<RoundScorePad game="uno" />);
    const who = group('Who went out?');
    press('Player 1', who);
    type('Player 2', '15');
    press('Player 2', who);
    type('Player 1', '7');
    press('Add round 1');
    expect(saved('uno').rounds).toEqual([{ game: 'uno', out: 1, hands: [7, 0] }]);
  });

  it('Hearts stores a moon shot as zeros for everyone, whatever was typed', () => {
    mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '5');
    press('Player 2', group('Did anyone shoot the moon?'));
    press('Add hand 1');
    expect(saved('hearts').rounds).toEqual([{ game: 'hearts', moon: 1, taken: [0, 0, 0] }]);
  });

  it('Golf waits for every score, zero included', () => {
    mountPad(<RoundScorePad game="golf" />);
    type('Player 1', '4');
    expect(screen.getByRole('button', { name: 'Add hole 1' })).toBeDisabled();
    expect(screen.getByText("Enter every player's score, 0 included.")).toBeInTheDocument();
    type('Player 2', '0');
    expect(screen.getByRole('button', { name: 'Add hole 1' })).toBeEnabled();
    expect(screen.queryByText("Enter every player's score, 0 included.")).not.toBeInTheDocument();
  });

  it('a first round says it was added, a later one its own number, a fixed one that it was saved', () => {
    seed('uno', ['Ana', 'Ben'], [{ game: 'uno', out: 0, hands: [0, 5] }]);
    mountPad(<RoundScorePad game="uno" />);
    press('Ben', group('Who went out?'));
    type('Ana', '9');
    press('Add round 2');
    expect(live()).toBe('Round 2 added.');
    press('Fix round 1');
    press('Ben', group('Who went out?'));
    press('Save');
    expect(live()).toBe('Round 1 saved.');
    // Fixing the second of two says the second, and the form is back to the next round, emptied.
    press('Fix round 2');
    type('Ana', '11');
    press('Save');
    expect(live()).toBe('Round 2 saved.');
    expect(heading()).toBe('Round 3');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(pressed('Ana', group('Who went out?'))).toBe('false');
    expect(saved('uno').rounds).toEqual([
      { game: 'uno', out: 1, hands: [0, 0] },
      { game: 'uno', out: 1, hands: [11, 0] },
    ]);
  });

  it('shows the form for the next round, emptied, after one is added', () => {
    mountPad(<RoundScorePad game="golf" />);
    type('Player 1', '4');
    type('Player 2', '6');
    press('Add hole 1');
    expect(heading()).toBe('Hole 2');
    expect(box('Player 1').value).toBe('');
    expect(box('Player 2').value).toBe('');
  });
});

describe('RoundScorePad: leaving a fix', () => {
  const open = () => {
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
    mountPad(<RoundScorePad game="golf" />);
    press('Fix hole 1');
  };

  it('Cancel puts the form back to the next round, emptied, and clears the announcement', () => {
    open();
    expect(live()).toBe('Editing hole 1.');
    press('Cancel');
    expect(live()).toBe('');
    expect(heading()).toBe('Hole 2');
    expect(box('Ana').value).toBe('');
    expect(box('Ben').value).toBe('');
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('Delete asks first, then drops the round and puts the form back to the next, emptied', () => {
    open();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    press('Delete');
    expect(confirm).toHaveBeenLastCalledWith('Delete hole 1?');
    expect(saved('golf').rounds).toHaveLength(1);
    expect(heading()).toBe('Fix hole 1');
    press('Delete');
    expect(saved('golf').rounds).toEqual([]);
    expect(live()).toBe('Hole 1 deleted.');
    expect(heading()).toBe('Hole 1');
    expect(box('Ana').value).toBe('');
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('New game while fixing asks, clears the rounds and the fix, and says so', () => {
    open();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
    expect(saved('golf')).toEqual({ names: ['Ana', 'Ben'], rounds: [], started: false });
    // Back to the setup: the names are kept, and Start begins the new game on an empty form.
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Ana');
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    press('Start');
    expect(heading()).toBe('Hole 1');
    expect(box('Ana').value).toBe('');
    expect(live()).toBe('');
  });

  it('a new game with no rounds asks nothing', () => {
    const confirm = vi.spyOn(window, 'confirm');
    mountPad(<RoundScorePad game="golf" />);
    press('New game');
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('opening a fix takes the reader to the form heading and focuses it, and nothing does so before', () => {
    const scrollIntoView = vi.fn();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: scrollIntoView, configurable: true });
    try {
      seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
      mountPad(<RoundScorePad game="golf" />);
      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(focus).not.toHaveBeenCalled();
      press('Fix hole 1');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
      expect(focus).toHaveBeenCalledTimes(1);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
    } finally {
      delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

describe('RoundScorePad: a saved game that is not one this pad could have written is ignored', () => {
  const fresh = (game: CardGameId) => JSON.parse(localStorage.getItem(KEY(game))!) as { names: string[] };
  const freshUno = { names: ['Player 1', 'Player 2'], rounds: [], started: false };

  it('Euchre holds exactly two partnerships', () => {
    seed('euchre', ['A', 'B', 'C'], []);
    mountPad(<RoundScorePad game="euchre" />);
    expect(fresh('euchre').names).toEqual(['Team 1', 'Team 2']);
  });

  it('a game keeps no more players than it allows', () => {
    seed(
      'uno',
      Array.from({ length: 11 }, (_, i) => `P${i}`),
      [],
    );
    mountPad(<RoundScorePad game="uno" />);
    expect(fresh('uno').names).toEqual(['Player 1', 'Player 2']);
  });

  it('every saved round has to be one, not only some', () => {
    seed(
      'uno',
      ['Ana', 'Ben'],
      [
        { game: 'uno', out: 0, hands: [0, 5] },
        { game: 'uno', out: 7, hands: [0, 5] },
      ],
    );
    mountPad(<RoundScorePad game="uno" />, setup);
    expect(saved('uno')).toEqual(freshUno);
  });

  it('a saved game that is valid is loaded, its players named and its rounds kept', () => {
    seed('hearts', ['Ana', 'Ben', 'Cy', 'Di'], [{ game: 'hearts', moon: null, taken: [10, 6, 10, 0] }]);
    mountPad(<RoundScorePad game="hearts" />);
    expect(
      within(standings())
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Ana 10', 'Ben 6', 'Cy 10', 'Di 0']);
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('a game saved before Start existed is in play once it has a round, and not before', () => {
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
    const played = mountPad(<RoundScorePad game="golf" />, setup);
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
    played.unmount();
    seed('golf', ['Ana', 'Ben'], []);
    mountPad(<RoundScorePad game="golf" />, setup);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });
});

describe('RoundScorePad: the players', () => {
  it('names a player whose name is cleared by their seat, a partnership as a team', () => {
    const { unmount } = mountPad(<RoundScorePad game="hearts" />, setup);
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: '  ' } });
    press('Start');
    expect(standing(1)).toHaveTextContent('Player 2 0');
    unmount();
    mountPad(<RoundScorePad game="euchre" />, setup);
    fireEvent.change(screen.getByRole('textbox', { name: 'Partnership 2 name' }), { target: { value: '' } });
    press('Start');
    expect(standing(1)).toHaveTextContent('Team 2 0');
  });

  it("calls Euchre's setup Partnerships, the others Players, and Spades' four by their seats", () => {
    const { unmount } = mountPad(<RoundScorePad game="euchre" />, setup);
    expect(screen.getByRole('region', { name: 'Partnerships' })).toBeInTheDocument();
    unmount();
    mountPad(<RoundScorePad game="spades" />, setup);
    expect(screen.getByRole('region', { name: 'Players' })).toBeInTheDocument();
    expect(screen.getByText('Partners sit opposite: players 1 and 3 against 2 and 4.')).toBeInTheDocument();
  });

  it('adds a player named for their seat, and the form has a box for them', () => {
    mountPad(<RoundScorePad game="golf" />, setup);
    press('Add player');
    expect(screen.getByRole('textbox', { name: 'Player 3 name' })).toHaveValue('Player 3');
    press('Start');
    type('Player 1', '1');
    type('Player 2', '2');
    type('Player 3', '5');
    expect(box('Player 3').value).toBe('5');
    expect(screen.getByRole('button', { name: 'Add hole 1' })).toBeEnabled();
    press('Add hole 1');
    expect(saved('golf').rounds).toEqual([{ game: 'golf', scores: [1, 2, 5] }]);
  });

  it('takes a player away, and the form has a box for each of those who are left', () => {
    mountPad(<RoundScorePad game="golf" />, setup);
    press('Add player');
    removeLast();
    expect(screen.queryByRole('textbox', { name: 'Player 3 name' })).not.toBeInTheDocument();
    press('Start');
    type('Player 1', '1');
    type('Player 2', '2');
    expect(screen.getByRole('button', { name: 'Add hole 1' })).toBeEnabled();
    press('Add hole 1');
    expect(saved('golf').rounds).toEqual([{ game: 'golf', scores: [1, 2] }]);
  });

  it('offers removal only above the fewest players, and adding only below the most', () => {
    const { unmount } = mountPad(<RoundScorePad game="hearts" />, setup);
    // Hearts: 3 to 5. At 3 nobody can be removed, at 5 nobody can be added.
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    press('Add player');
    expect(removeButtons().at(-1)).toBeEnabled();
    press('Add player');
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    unmount();
    mountPad(<RoundScorePad game="uno" />, setup);
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
  });

  it('locks the names in at Start: no box, no removal, no adding, for teams as for players', () => {
    const { unmount } = mountPad(<RoundScorePad game="hearts" />, setup);
    press('Add player');
    press('Start');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
    expect(within(standings()).getAllByRole('listitem')).toHaveLength(4);
    unmount();
    mountPad(<RoundScorePad game="spades" />, setup);
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
  });
});

describe('RoundScorePad: the standings and how the game stands', () => {
  it('crowns no one while the game is on, only the winner once it is over', () => {
    const { unmount } = mountPad(<RoundScorePad game="uno" />);
    expect(
      within(standings())
        .getAllByRole('listitem')
        .some((li) => li.firstElementChild!.classList.contains('sc-win')),
    ).toBe(false);
    unmount();
    seed('uno', ['Ana', 'Ben'], [{ game: 'uno', out: 1, hands: [8, 0] }]);
    const ahead = mountPad(<RoundScorePad game="uno" />);
    expect(
      within(standings())
        .getAllByRole('listitem')
        .some((li) => li.firstElementChild!.classList.contains('sc-win')),
    ).toBe(false);
    ahead.unmount();
    localStorage.clear();
    seed('uno', ['Ana', 'Ben'], [{ game: 'uno', out: 1, hands: [500, 0] }]);
    mountPad(<RoundScorePad game="uno" />);
    const [ana, ben] = within(standings()).getAllByRole('listitem');
    expect(ana.firstElementChild).not.toHaveClass('sc-win');
    expect(ben.firstElementChild).toHaveClass('sc-win');
  });

  it('says only how far a game of rounds has got, never how it is won (the scoring rules do)', () => {
    const { unmount } = mountPad(<RoundScorePad game="golf" />);
    expect(within(standings()).queryByRole('status')).not.toBeInTheDocument();
    unmount();
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
    const golf = mountPad(<RoundScorePad game="golf" />);
    expect(status()).toBe('1 of 9 played.');
    golf.unmount();
    seed('hearts', ['Ana', 'Ben', 'Cy'], [{ game: 'hearts', moon: null, taken: [10, 6, 10] }]);
    mountPad(<RoundScorePad game="hearts" />);
    expect(within(standings()).queryByRole('status')).not.toBeInTheDocument();
  });

  it('says who won once the game is over, with Undo and New game below, Undo gone while fixing a round', () => {
    seed('uno', ['Ana', 'Ben'], [{ game: 'uno', out: 0, hands: [0, 500] }]);
    mountPad(<RoundScorePad game="uno" />);
    expect(status()).toBe('Ana wins.500');
    expect(screen.getAllByRole('button', { name: 'New game' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Undo last round' })).toBeInTheDocument();
    press('Fix round 1');
    expect(screen.getAllByRole('button', { name: 'New game' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Undo last round' })).not.toBeInTheDocument();
  });
});

describe('RoundScorePad: the form of each game', () => {
  it('Hearts: the moon choice starts on No, and No comes back to the boxes', () => {
    mountPad(<RoundScorePad game="hearts" />);
    const moon = group('Did anyone shoot the moon?');
    expect(pressed('No', moon)).toBe('true');
    expect(pressed('Player 1', moon)).toBe('false');
    expect(pressed('Player 2', moon)).toBe('false');
    press('Player 2', moon);
    expect(pressed('No', moon)).toBe('false');
    expect(pressed('Player 2', moon)).toBe('true');
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    press('No', moon);
    expect(pressed('No', moon)).toBe('true');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(3);
    expect(screen.queryByText(/scores 0 and everyone else/)).not.toBeInTheDocument();
  });

  it('only Hearts asks about the moon, only Euchre who chose trump, and Golf and Spades neither', () => {
    for (const game of ['uno', 'golf', 'spades'] as const) {
      const { unmount } = mountPad(<RoundScorePad game={game} />);
      expect(screen.queryByRole('group', { name: 'Did anyone shoot the moon?' })).not.toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Who chose trump?' })).not.toBeInTheDocument();
      if (game !== 'uno') expect(screen.queryByRole('group', { name: 'Who went out?' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('keeps each box to what it can hold: no minus, and the most a hand can have', () => {
    const uno = mountPad(<RoundScorePad game="uno" />);
    press('Player 1', group('Who went out?'));
    type('Player 2', '-5');
    expect(box('Player 2').value).toBe('0');
    type('Player 2', '5000');
    expect(box('Player 2').value).toBe('999');
    uno.unmount();
    const hearts = mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '-4');
    expect(box('Player 1').value).toBe('0');
    type('Player 1', '40');
    expect(box('Player 1').value).toBe('26');
    hearts.unmount();
    mountPad(<RoundScorePad game="spades" />);
    type('Player 1 bid', '-3');
    expect(box('Player 1 bid').value).toBe('0');
    type('Player 1 bid', '20');
    expect(box('Player 1 bid').value).toBe('13');
    type('Player 2 tricks', '-1');
    expect(box('Player 2 tricks').value).toBe('0');
    type('Player 2 tricks', '20');
    expect(box('Player 2 tricks').value).toBe('13');
  });
});

describe('RoundScorePad: what is said while a Hearts hand is typed in', () => {
  it('shows nothing for the round until it can be scored', () => {
    mountPad(<RoundScorePad game="hearts" />);
    expect(screen.queryByText(/ · /)).not.toBeInTheDocument();
    expect(screen.queryByText('Enter the points each player took.')).not.toBeInTheDocument();
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    type('Player 1', '0');
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    type('Player 1', '10');
    expect(screen.getByText("10 of the hand's 26 points so far.")).toBeInTheDocument();
    expect(screen.queryByText(/ · /)).toBeInTheDocument();
  });

  it('shows the score a round will make once it is complete', () => {
    mountPad(<RoundScorePad game="uno" />);
    expect(screen.queryByText(/ · /)).not.toBeInTheDocument();
    press('Player 1', group('Who went out?'));
    type('Player 2', '12');
    expect(screen.getByText('Player 1 +12 · Player 2 0')).toBeInTheDocument();
  });

  it('is progress, not a warning, until the hand is 26 or the last box is in', () => {
    mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '10');
    expect(screen.queryByText(/These add up to/)).not.toBeInTheDocument();
    type('Player 2', '16');
    // 26 with a box still empty is complete: nothing to say, not a warning, not "so far".
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    expect(screen.queryByText(/These add up to/)).not.toBeInTheDocument();
    expect(screen.queryByText(/One player took all 26/)).not.toBeInTheDocument();
  });

  it('warns once one box holds the whole hand, with the others still empty', () => {
    mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '26');
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    expect(screen.getByText(/One player took all 26/)).toBeInTheDocument();
  });

  it('warns of a hand past 26 even with a box still empty', () => {
    mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '20');
    type('Player 2', '20');
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    expect(screen.getByText(/These add up to 40/)).toBeInTheDocument();
  });

  it('says nothing of a hand so far once someone is said to have shot the moon', () => {
    mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '10');
    expect(screen.getByText(/so far/)).toBeInTheDocument();
    press('Player 2', group('Did anyone shoot the moon?'));
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
  });
});

const fillSpades = (bids: number[], tricks: number[]) => {
  bids.forEach((b, i) => type(`Player ${i + 1} bid`, String(b)));
  tricks.forEach((t, i) => type(`Player ${i + 1} tricks`, String(t)));
};
const warnings = () => document.querySelectorAll('.notice-warning');
const standing = (i: number) => within(standings()).getAllByRole('listitem')[i];

describe('RoundScorePad: Spades', () => {
  it('waits for every bid and every trick count, and says so until they are in', () => {
    mountPad(<RoundScorePad game="spades" />);
    const add = () => screen.getByRole('button', { name: 'Add hand 1' });
    const missing = "Enter every bid (0 for nil) and every player's tricks.";
    expect(add()).toBeDisabled();
    expect(screen.getByText(missing)).toBeInTheDocument();
    type('Player 1 bid', '3');
    expect(add()).toBeDisabled();
    fillSpades([3, 2, 4, 1], [4, 3, 3, 3]);
    expect(add()).toBeEnabled();
    expect(screen.queryByText(missing)).not.toBeInTheDocument();
    // Any one box left empty holds the round back, a bid or a trick count.
    fireEvent.change(box('Player 4 tricks'), { target: { value: '' } });
    expect(add()).toBeDisabled();
    type('Player 4 tricks', '3');
    fireEvent.change(box('Player 2 bid'), { target: { value: '' } });
    expect(add()).toBeDisabled();
  });

  it('scores the partnerships, seats 1 and 3 against 2 and 4, and keeps what it entered', () => {
    mountPad(<RoundScorePad game="spades" />);
    fillSpades([3, 2, 4, 1], [4, 3, 3, 3]);
    expect(screen.getByText('Player 1 & Player 3 +70 · Player 2 & Player 4 +33')).toBeInTheDocument();
    expect(warnings()).toHaveLength(0);
    press('Add hand 1');
    expect(saved('spades').rounds).toEqual([{ game: 'spades', bids: [3, 2, 4, 1], tricks: [4, 3, 3, 3] }]);
    expect(standing(0)).toHaveTextContent('Player 1 & Player 30 bags 70');
    expect(standing(1)).toHaveTextContent('Player 2 & Player 43 bags 33');
    expect(within(standings()).getAllByRole('listitem')).toHaveLength(2);
    expect(standing(0)).toHaveTextContent('0 bags');
    expect(standing(1)).toHaveTextContent('3 bags');
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Hand',
      'Player 1 & Player 3',
      'Player 2 & Player 4',
    ]);
  });

  it('says 1 bag in the singular', () => {
    mountPad(<RoundScorePad game="spades" />);
    fillSpades([3, 3, 3, 3], [4, 3, 3, 3]);
    press('Add hand 1');
    expect(standing(0)).toHaveTextContent('1 bag');
    expect(standing(0).textContent).not.toContain('1 bags');
    expect(standing(1)).toHaveTextContent('0 bags');
  });

  it('warns of tricks that do not add up to 13, and still lets the hand in', () => {
    mountPad(<RoundScorePad game="spades" />);
    fillSpades([3, 2, 4, 1], [4, 3, 3, 2]);
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toHaveTextContent('The tricks add up to 12. A hand has 13.');
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeEnabled();
  });

  it('says nothing of bags in the other games, and nothing of partners', () => {
    seed('hearts', ['Ana', 'Ben', 'Cy'], [{ game: 'hearts', moon: null, taken: [10, 6, 10] }]);
    mountPad(<RoundScorePad game="hearts" />);
    expect(screen.queryByText(/bag/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Partners sit opposite/)).not.toBeInTheDocument();
    expect(within(standings()).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('RoundScorePad: Euchre', () => {
  it('asks who chose trump, then how many tricks, then enters the hand', () => {
    mountPad(<RoundScorePad game="euchre" />);
    const add = () => screen.getByRole('button', { name: 'Add hand 1' });
    expect(add()).toBeDisabled();
    expect(screen.getByText('Choose who chose trump.')).toBeInTheDocument();
    const trump = group('Who chose trump?');
    press('Team 2', trump);
    expect(pressed('Team 2', trump)).toBe('true');
    expect(pressed('Team 1', trump)).toBe('false');
    expect(add()).toBeDisabled();
    expect(screen.getByText('Choose how many tricks they took.')).toBeInTheDocument();
    const tricks = group('Tricks they took');
    expect(
      within(tricks)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['0', '1', '2', '3', '4', '5']);
    press('5', tricks);
    expect(pressed('5', tricks)).toBe('true');
    expect(add()).toBeEnabled();
    expect(screen.getByText('Team 1 0 · Team 2 +2')).toBeInTheDocument();
    const alone = screen.getByRole('checkbox', { name: 'One of them went alone' });
    expect(alone).not.toBeChecked();
    fireEvent.click(alone);
    expect(alone).toBeChecked();
    expect(screen.getByText('Team 1 0 · Team 2 +4')).toBeInTheDocument();
    press('Add hand 1');
    expect(saved('euchre').rounds).toEqual([{ game: 'euchre', makers: 1, tricks: 5, alone: true }]);
    // The next hand starts clean: nobody chose, no tricks, nobody alone.
    expect(pressed('Team 2', group('Who chose trump?'))).toBe('false');
    expect(pressed('5', group('Tricks they took'))).toBe('false');
    expect(screen.getByRole('checkbox', { name: 'One of them went alone' })).not.toBeChecked();
    expect(standing(1)).toHaveTextContent('Team 2 4');
    expect(standing(0)).toHaveTextContent('Team 1 0');
  });

  it('the makers who are euchred score nothing and the other team 2', () => {
    mountPad(<RoundScorePad game="euchre" />);
    press('Team 1', group('Who chose trump?'));
    press('2', group('Tricks they took'));
    expect(screen.getByText('Team 1 0 · Team 2 +2')).toBeInTheDocument();
  });
});

describe('RoundScorePad: a saved game that cannot be read is ignored', () => {
  const freshUno = { names: ['Player 1', 'Player 2'], rounds: [], started: false };

  it('too few players, or one that is not a name', () => {
    seed('uno', ['Ana'], []);
    const first = mountPad(<RoundScorePad game="uno" />, setup);
    expect(saved('uno')).toEqual(freshUno);
    first.unmount();
    localStorage.setItem(KEY('uno'), JSON.stringify({ names: ['Ana', 'Ben', 5], rounds: [] }));
    mountPad(<RoundScorePad game="uno" />, setup);
    expect(saved('uno')).toEqual(freshUno);
  });

  it('text that is not JSON', () => {
    localStorage.setItem(KEY('uno'), '{not json');
    mountPad(<RoundScorePad game="uno" />, setup);
    expect(saved('uno')).toEqual(freshUno);
  });
});

describe('RoundScorePad: the players, renamed', () => {
  it('a name typed shows in the choices and the standings, for that player only', () => {
    mountPad(<RoundScorePad game="hearts" />, setup);
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: 'Zed' } });
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Player 1');
    expect(screen.getByRole('textbox', { name: 'Player 2 name' })).toHaveValue('Zed');
    expect(screen.getByRole('textbox', { name: 'Player 3 name' })).toHaveValue('Player 3');
    press('Start');
    expect(standing(1)).toHaveTextContent('Zed 0');
    expect(screen.getByRole('button', { name: 'Zed', pressed: false })).toBeInTheDocument();
  });

  it('asks for the names before the first round, and not again once a round is in', () => {
    const { unmount } = mountPad(<RoundScorePad game="golf" />, setup);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Standings' })).not.toBeInTheDocument();
    unmount();
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
    mountPad(<RoundScorePad game="golf" />);
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });
});

describe('RoundScorePad: Undo and New game', () => {
  it('Undo last hole takes the last round back into the form and is gone with none to take', () => {
    mountPad(<RoundScorePad game="golf" />);
    expect(screen.queryByRole('button', { name: 'Undo last hole' })).not.toBeInTheDocument();
    type('Player 1', '4');
    type('Player 2', '6');
    press('Add hole 1');
    type('Player 1', '1');
    type('Player 2', '2');
    press('Add hole 2');
    press('Undo last hole');
    expect(saved('golf').rounds).toEqual([{ game: 'golf', scores: [4, 6] }]);
    expect(live()).toBe('Hole 2 taken back.');
    expect(heading()).toBe('Hole 2');
    expect([box('Player 1').value, box('Player 2').value]).toEqual(['1', '2']);
    press('Undo last hole');
    expect(saved('golf').rounds).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Undo last hole' })).not.toBeInTheDocument();
  });

  it('Undo is not offered while a round is being fixed', () => {
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
    mountPad(<RoundScorePad game="golf" />);
    expect(screen.getByRole('button', { name: 'Undo last hole' })).toBeInTheDocument();
    press('Fix hole 1');
    expect(screen.queryByRole('button', { name: 'Undo last hole' })).not.toBeInTheDocument();
  });

  it('Undo takes a Hearts moon shot back with its player pressed', () => {
    seed('hearts', ['Ana', 'Ben', 'Cy'], [{ game: 'hearts', moon: 1, taken: [0, 0, 0] }]);
    mountPad(<RoundScorePad game="hearts" />);
    press('Undo last hand');
    expect(pressed('Ben', group('Did anyone shoot the moon?'))).toBe('true');
  });

  it('New game keeps the names, clears the scores and asks for Start again', () => {
    seed('golf', ['Ana', 'Ben'], [{ game: 'golf', scores: [3, 5] }]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mountPad(<RoundScorePad game="golf" />);
    press('New game');
    expect(screen.getByRole('textbox', { name: 'Player 1 name' })).toHaveValue('Ana');
    expect(screen.getByRole('textbox', { name: 'Player 2 name' })).toHaveValue('Ben');
    press('Start');
    expect(standing(0)).toHaveTextContent('Ana 0');
  });
});

describe('RoundScorePad: Golf', () => {
  it('flips a score to its minus and back from the ± button, and takes a minus where Uno does not', () => {
    mountPad(<RoundScorePad game="golf" />);
    expect(box('Player 1')).not.toHaveAttribute('min');
    type('Player 1', '5');
    press("± Switch Player 1's sign");
    expect(box('Player 1').value).toBe('-5');
    press("± Switch Player 1's sign");
    expect(box('Player 1').value).toBe('5');
    expect(box('Player 2').value).toBe('');
    type('Player 2', '-7');
    expect(box('Player 2').value).toBe('-7');
    type('Player 2', '-700');
    expect(box('Player 2').value).toBe('-99');
  });

  it('Uno boxes take no minus', () => {
    mountPad(<RoundScorePad game="uno" />);
    press('Player 1', group('Who went out?'));
    expect(box('Player 2')).toHaveAttribute('min', '0');
  });
});

describe('RoundScorePad: Delete removes only the round being fixed', () => {
  const rounds = [
    { game: 'golf', scores: [3, 5] },
    { game: 'golf', scores: [4, 1] },
  ];

  it('the first of two leaves the second, and the second leaves the first', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    seed('golf', ['Ana', 'Ben'], rounds);
    mountPad(<RoundScorePad game="golf" />);
    press('Fix hole 1');
    press('Delete');
    expect(saved('golf').rounds).toEqual([rounds[1]]);
    press('Fix hole 1');
    expect(box('Ana').value).toBe('4');
    press('Cancel');
  });

  it('the second of two leaves the first', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    seed('golf', ['Ana', 'Ben'], rounds);
    mountPad(<RoundScorePad game="golf" />);
    press('Fix hole 2');
    press('Delete');
    expect(saved('golf').rounds).toEqual([rounds[0]]);
    expect(live()).toBe('Hole 2 deleted.');
  });
});

describe('RoundScorePad: the sheet of rounds', () => {
  const rounds = [
    { game: 'golf', scores: [3, 5] },
    { game: 'golf', scores: [4, 1] },
  ];

  it('is not there before a round, and then names itself, its columns, its rows and its totals', () => {
    const { unmount } = mountPad(<RoundScorePad game="golf" />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    unmount();
    seed('golf', ['Ana', 'Ben'], rounds);
    mountPad(<RoundScorePad game="golf" />);
    const table = screen.getByRole('table', { name: 'Scores by hole' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Hole', 'Ana', 'Ben']);
    const rows = within(table).getAllByRole('row');
    expect(rows.map((r) => Array.from(r.children).map((c) => c.textContent))).toEqual([
      ['Hole', 'Ana', 'Ben'],
      ['1', '3', '5'],
      ['2', '4', '1'],
      ['Total', '7', '6'],
    ]);
  });

  it('marks the row being fixed, and only that one', () => {
    seed('golf', ['Ana', 'Ben'], rounds);
    mountPad(<RoundScorePad game="golf" />);
    press('Fix hole 2');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    const marked = (row: HTMLElement) => Array.from(row.children).map((c) => c.classList.contains('bg-blue-bg'));
    expect(marked(rows[1])).toEqual([false, false, false]);
    expect(marked(rows[2])).toEqual([true, true, true]);
    expect(marked(rows[3])).toEqual([false, false, false]);
  });
});

describe('RoundScorePad: a game that is over', () => {
  it('shows no form for the next round, a tie names both, and fixing a round brings the form back', () => {
    seed(
      'uno',
      ['Ana', 'Ben'],
      [
        { game: 'uno', out: 0, hands: [0, 500] },
        { game: 'uno', out: 1, hands: [500, 0] },
      ],
    );
    mountPad(<RoundScorePad game="uno" />);
    expect(status()).toBe('Ana and Ben tie for the win.500');
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add round/ })).not.toBeInTheDocument();
    press('Fix round 2');
    expect(heading()).toBe('Fix round 2');
    expect(screen.getByRole('heading', { level: 2 })).toHaveAttribute('tabindex', '-1');
  });

  it('shows a crown on the winner only once the game is over', () => {
    seed('uno', ['Ana', 'Ben'], [{ game: 'uno', out: 1, hands: [8, 0] }]);
    const ahead = mountPad(<RoundScorePad game="uno" />);
    expect(standing(1).querySelector('svg')).toBeNull();
    ahead.unmount();
    localStorage.clear();
    seed('uno', ['Ana', 'Ben'], [{ game: 'uno', out: 1, hands: [500, 0] }]);
    const { unmount } = mountPad(<RoundScorePad game="uno" />);
    expect(standing(0).querySelector('svg')).toBeNull();
    expect(standing(1).querySelector('svg')).not.toBeNull();
    unmount();
    localStorage.clear();
    mountPad(<RoundScorePad game="uno" />);
    expect(standing(0).querySelector('svg')).toBeNull();
    expect(standing(1).querySelector('svg')).toBeNull();
  });
});

describe('RoundScorePad: what the Add button points to', () => {
  it('names the missing line while the round cannot be added, and nothing once it can', () => {
    mountPad(<RoundScorePad game="golf" />);
    const add = screen.getByRole('button', { name: 'Add hole 1' });
    const id = add.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)).toHaveTextContent("Enter every player's score, 0 included.");
    type('Player 1', '10');
    type('Player 2', '4');
    expect(screen.getByRole('button', { name: 'Add hole 1' })).not.toHaveAttribute('aria-describedby');
  });

  it('Hearts says nothing of what to enter: the boxes say it', () => {
    mountPad(<RoundScorePad game="hearts" />);
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add hand 1' })).not.toHaveAttribute('aria-describedby');
  });

  it('a Hearts hand with every box in that falls short of 26 is warned, not called progress', () => {
    mountPad(<RoundScorePad game="hearts" />);
    type('Player 1', '10');
    type('Player 2', '6');
    type('Player 3', '5');
    expect(screen.queryByText(/so far/)).not.toBeInTheDocument();
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toHaveTextContent('These add up to 21.');
  });

  it('a round with nothing to warn of has no notice, and a hand in progress has none either', () => {
    mountPad(<RoundScorePad game="hearts" />);
    expect(warnings()).toHaveLength(0);
    type('Player 1', '10');
    expect(warnings()).toHaveLength(0);
  });
});

describe('RoundScorePad: each player in their own colour', () => {
  it('Hearts: a box label and a moon choice carry the colour of that player card', () => {
    mountPad(<RoundScorePad game="hearts" />);
    const moon = group('Did anyone shoot the moon?');
    for (const [i, n] of ['Player 1', 'Player 2', 'Player 3'].entries()) {
      expect(screen.getByText(n, { selector: 'label' })).toHaveClass(TEAM_TEXT[i]);
      expect(within(moon).getByText(n)).toHaveClass(TEAM_TEXT[i]);
      expect(within(standings()).getByText(n)).toHaveClass(TEAM_TEXT[i]);
    }
    expect(within(moon).getByText('No')).not.toHaveClass(TEAM_TEXT[0]);
  });
});

describe('RoundScorePad: typed names marked for the layout lint', () => {
  it('Hearts: marks a player’s name in the moon choice and on its box, never the moon’s No', () => {
    mountPad(<RoundScorePad game="hearts" />);
    const moon = group('Did anyone shoot the moon?');
    expect(within(moon).getByText('Player 1')).toHaveAttribute('data-lint-input', 'true');
    expect(screen.getByText('Player 1', { selector: 'label' })).toHaveAttribute('data-lint-input', 'true');
    expect(within(moon).getByText('No')).not.toHaveAttribute('data-lint-input');
  });
});
