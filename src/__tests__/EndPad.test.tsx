import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import EndPad from '../components/EndPad';
import type { CodedPadSpec, PadField } from '../data/pads';
import { fakeLog, savedPlayers, withPadLog } from './helpers/padLog';
import { removeButtons, removeLast } from './helpers/removeLast';
import { cells, fill, heads, keys, press, sheet, showResults, square, totals, winners } from './helpers/scoreSheet';
import { startPad } from './helpers/startPad';

// The pad for a game scored at the end: its saved game, setup, held cards, result, ties and New game.
// What each game's rows add up to is in pad.test.ts, and the sheet itself in ScoreTable.test.tsx.

// Pads ask through useConfirm; here window.confirm's spy answers. ConfirmSheet.test.tsx covers the sheet.
vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));
const fanfare = vi.hoisted(() => vi.fn<() => void>());
vi.mock('../client/tableSound', () => ({ playFanfare: fanfare }));

const KEY = 'pad-test';
const HELD = `${KEY}:held`;
const holder = (id: string, label: string, each: number): PadField => ({
  id,
  label,
  input: 'holder',
  points: { each },
});
const SPEC: CodedPadSpec = {
  name: 'Test',
  seats: { min: 2, max: 4 },
  sides: 'players',
  best: 'high',
  fields: [
    { id: 'towns', label: 'Towns', input: 'number', negative: true },
    { id: 'coins', label: 'Coins', input: 'number', points: { each: 1, per: 3 } },
    holder('road', 'Road', 2),
    holder('army', 'Army', 1),
  ],
  ties: [{ id: 'coins', by: 'entered', label: 'coins' }],
  tied: (place) => `so they share ${place} place`,
};

const pad = (spec: Partial<CodedPadSpec> = {}, preview?: boolean, rule?: string) => {
  const all = { ...SPEC, ...spec };
  return (
    <MemoryRouter>
      <EndPad
        spec={all}
        storageKey={KEY}
        seats={all.seats}
        ruleLines={(players) => [{ text: rule ?? `Rules for ${players}.` }]}
        slug="azul"
        preview={preview}
      />
    </MemoryRouter>
  );
};
const show = (spec: Partial<CodedPadSpec> = {}) => render(pad(spec));
const started = (spec: Partial<CodedPadSpec> = {}) => {
  const view = show(spec);
  startPad();
  return view;
};

const player = (id: number, name: string, values: Record<string, unknown> = {}) => ({ id, name, values });
const save = (game: unknown) => localStorage.setItem(KEY, JSON.stringify(game));
const saved = () =>
  JSON.parse(localStorage.getItem(KEY)!) as { players: ReturnType<typeof player>[]; started: boolean };
const held = () => JSON.parse(localStorage.getItem(HELD)!) as Record<string, number>;
const names = () => screen.getAllByRole('textbox').map((b) => (b as HTMLInputElement).value);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const confirms = (answer: boolean) => vi.spyOn(window, 'confirm').mockReturnValue(answer);

const FRESH = ['Player 1', 'Player 2'];

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  fanfare.mockClear();
});

describe('the saved game', () => {
  it('comes back as it was left, with its keys closed', () => {
    save({ players: [player(5, 'Ann', { towns: '3' }), player(6, 'Bo')], started: true });
    show();
    expect(heads()).toEqual(['Ann 3', 'Bo 0']);
    expect(keys()).toBeNull();
  });

  it('is in play when saved before Start was kept, and at the setup when not started', () => {
    save({ players: [player(5, 'Ann'), player(6, 'Bo')], active: 0 });
    show();
    expect(heads()).toEqual(['Ann 0', 'Bo 0']);
    cleanup();
    save({ players: [player(5, 'Ann'), player(6, 'Bo')], started: false });
    show();
    expect(names()).toEqual(['Ann', 'Bo']);
  });

  it('may have the fewest or the most players, and an id of 0', () => {
    const four = ['A', 'B', 'C', 'D'].map((n, i) => player(i, n));
    for (const players of [four.slice(0, 2), four]) {
      save({ players });
      show();
      expect(heads()).toHaveLength(players.length);
      cleanup();
    }
  });

  const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map((n, i) => player(i + 1, n));
  it.each([
    ['too few players', { players: [a] }],
    ['too many players', { players: [a, b, c, d, e] }],
    ['no list of players', { players: 'AB' }],
    ['an object for the players', { players: { length: 2, 0: a, 1: b } }],
    ['a player that is a number', { players: [a, 7] }],
    ['a player that is null', { players: [a, null] }],
    ['a fractional id', { players: [a, player(1.5, 'B')] }],
    ['a negative id', { players: [a, player(-1, 'B')] }],
    ['an id that is text', { players: [a, { ...b, id: '2' }] }],
    ['a name that is a number', { players: [a, { ...b, name: 7 }] }],
    ['no values', { players: [a, { id: 2, name: 'B' }] }],
    ['null for the values', { players: [a, { ...b, values: null }] }],
    ['text for the values', { players: [a, { ...b, values: 'abc' }] }],
    ['a number for the values', { players: [a, { ...b, values: 5 }] }],
    ['a value that is no text', { players: [a, player(2, 'B', { towns: '1', coins: 5 })] }],
    ['two players with one id', { players: [a, player(1, 'B')] }],
    ['a list that is not a game', [a, b]],
    ['nothing', null],
  ])('starts fresh at the setup from one with %s', (_what, game) => {
    save(game);
    show();
    expect(names()).toEqual(FRESH);
  });

  it('starts fresh from one that is not JSON', () => {
    localStorage.setItem(KEY, '{"players":');
    show();
    expect(names()).toEqual(FRESH);
  });

  it('numbers new players after the highest saved id', () => {
    save({ players: [player(1000000, 'A'), player(1000001, 'B')], started: false });
    show();
    click('Add player');
    expect(saved().players.map((p) => p.id)).toEqual([1000000, 1000001, 1000002]);
  });

  it('is kept as it changes', () => {
    show();
    expect(saved().started).toBe(false);
    startPad();
    fill('Towns', '9', 'Player 2');
    expect(saved().started).toBe(true);
    expect(saved().players.map((p) => p.values)).toEqual([{}, { towns: '9' }]);
  });
});

describe('the setup', () => {
  it('asks for names first, then opens the first player’s first square', () => {
    show();
    expect(names()).toEqual(FRESH);
    expect(screen.queryByRole('table')).toBeNull();
    startPad();
    expect(square('Towns', 'Player 1')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('heads a rule by its row, a Kingdom card’s own even when the card is not in this game', () => {
    const fields: PadField[] = [
      { id: 'towns', label: 'Towns', input: 'number' },
      { id: 'duke', label: 'Dukes', input: 'number', when: 'duke' },
    ];
    const headings = (options?: CodedPadSpec['options']) => {
      const { unmount } = render(pad({ fields, options, ties: undefined }, false, 'Each Duke is worth 1 point.'));
      const shown = [...document.querySelectorAll('h2')].map((h) => h.textContent!.trim());
      unmount();
      return shown;
    };
    expect(headings('kingdom')).toContain('Dukes');
    expect(headings()).not.toContain('Dukes');
  });

  it.each([
    ['at the foot of the screen', undefined, true],
    ['under the sheet in the review pop-up', true, false],
  ])('opens the keys %s', (_, preview, docked) => {
    render(pad({}, preview));
    startPad();
    expect(keys().className.includes(':fixed')).toBe(docked);
  });

  it('adds players to the most, takes them back to the fewest and renames them', () => {
    show({ seats: { min: 2, max: 3 } });
    expect(screen.queryAllByRole('button', { name: /^Remove / })).toHaveLength(0);
    click('Add player');
    expect(names()).toEqual([...FRESH, 'Player 3']);
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Player 1 name'), { target: { value: 'Ann' } });
    fireEvent.click(removeButtons()[1]!);
    expect(saved().players.map((p) => p.name)).toEqual(['Ann', 'Player 3']);
  });

  it('calls a player with no name by their seat, and trims the rest', () => {
    save({ players: [player(1, ' A '), player(2, ' ')] });
    show();
    expect(heads()).toEqual(['A 0', 'Player 2 0']);
  });

  it('has the Scoring Rules for the players in, on the setup and under the sheet', () => {
    show();
    expect(screen.getByText('Rules for 2.')).toBeInTheDocument();
    click('Add player');
    expect(screen.getByText('Rules for 3.')).toBeInTheDocument();
    startPad();
    expect(screen.getByText('Rules for 3.')).toBeInTheDocument();
  });

  it.each([
    [{ min: 3, max: 5 }, 'Rules for 3.'],
    [{ min: 1, max: 1 }, 'Rules for 1.'],
  ])('has the rules for a count it seats (%o)', (seats, text) => {
    show({ seats });
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe('a held card', () => {
  const two = () => save({ players: [player(5, 'P5'), player(6, 'P6')] });

  it('belongs to one player at a time, and is kept by their id', () => {
    two();
    show();
    fill('Road', '+2', 'P5');
    fill('Army', '+1', 'P5');
    expect(held()).toEqual({ road: 5, army: 5 });
    expect(totals()).toEqual(['3', '0']);
    fill('Road', '+2', 'P6');
    expect(held()).toEqual({ army: 5, road: 6 });
    expect([cells('Road'), cells('Army')]).toEqual([
      ['', '2'],
      ['1', ''],
    ]);
    fill('Road', '0', 'P6');
    expect(held()).toEqual({ army: 5 });
  });

  it('stays with its holder when another player says they don’t have it', () => {
    two();
    show();
    fill('Road', '+2', 'P5');
    fill('Road', '0', 'P6');
    expect(held()).toEqual({ road: 5 });
  });

  it('comes back with the saved game', () => {
    two();
    localStorage.setItem(HELD, JSON.stringify({ road: 6, army: 5 }));
    show();
    expect(totals()).toEqual(['1', '2']);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['nothing', null],
    ['null', 'null'],
    ['a list', '[7, 8]'],
    ['a number', '7'],
  ])('is nobody’s from %s', (_what, text) => {
    two();
    if (text !== null) localStorage.setItem(HELD, text);
    show();
    expect(heads()).toEqual(['P5 0', 'P6 0']);
    expect(held()).toEqual({});
  });

  it('is dropped for a holder not at the table, the others kept', () => {
    two();
    localStorage.setItem(HELD, JSON.stringify({ road: 99, army: 6 }));
    show();
    expect(held()).toEqual({ army: 6 });
  });

  it('is let go when its player leaves the table, and only theirs', () => {
    save({ players: [player(5, 'A'), player(6, 'B'), player(7, 'C')], started: false });
    localStorage.setItem(HELD, JSON.stringify({ road: 7, army: 5 }));
    show();
    removeLast();
    expect(held()).toEqual({ army: 5 });
  });
});

describe('the result', () => {
  it('waits for a score, and for See results or Done', () => {
    started();
    fireEvent.click(square('Towns'));
    expect(screen.queryByRole('button', { name: 'See results' })).toBeNull();
    fill('Towns', '5');
    expect(screen.queryByRole('button', { name: 'See results' })).toBeNull();
    fireEvent.click(square('Towns'));
    expect(winners()).toEqual([]);
    click('See results');
    expect(winners()).toEqual(['Player 1']);
    expect(cells('Place')).toEqual(['1st', '2nd']);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.5 points');
    expect(fanfare).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'See results' })).toBeNull();
  });

  it('shows from Done on the last square, but not for a sheet with nothing entered', () => {
    started();
    fireEvent.click(square('Army', 'Player 2'));
    press('0', 'Done');
    expect(keys()).toBeNull();
    expect(winners()).toEqual([]);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(square('Army', 'Player 2'));
    press('+1', 'Done');
    expect(winners()).toEqual(['Player 2']);
    expect(screen.getByRole('status')).toHaveTextContent('Player 2 wins.1 point');
  });

  it('has the focus once it shows, from See results and from Done', () => {
    started();
    fill('Towns', '5');
    showResults();
    expect(document.activeElement).toHaveTextContent(/^Player 1 wins\.5 points$/);
    fill('Army', '+1', 'Player 2');
    press('Done');
    expect(document.activeElement).toHaveTextContent(/^Player 1 wins\.5 points$/);
  });

  it('counts a 0 as a score, and a square emptied again as none', () => {
    started();
    fill('Towns', '5');
    press('Delete');
    fireEvent.click(square('Towns'));
    expect(screen.queryByRole('button', { name: 'See results' })).toBeNull();
    fill('Towns', '0', 'Player 2');
    showResults();
    expect(cells('Place')).toEqual(['1st', '1st']);
  });

  it('goes away when a square is opened again, and comes back with the new score', () => {
    started();
    fill('Towns', '5');
    showResults();
    fireEvent.click(square('Towns', 'Player 2'));
    expect(winners()).toEqual([]);
    expect(within(sheet()).queryByRole('rowheader', { name: 'Place' })).toBeNull();
    press('8');
    showResults();
    expect(winners()).toEqual(['Player 2']);
  });

  it('is the lowest total’s where fewer points win', () => {
    started({ best: 'low', ties: undefined });
    fill('Towns', '5');
    fill('Towns', '8', 'Player 2');
    showResults();
    expect(winners()).toEqual(['Player 1']);
  });

  it('calls the points what the game does', () => {
    started({ unit: 'VP' });
    fill('Towns', '-5');
    fill('Towns', '-8', 'Player 2');
    showResults();
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.−5 VP');
  });

  it('is saved to the play log, and edited there when a score changes', () => {
    const log = fakeLog();
    render(withPadLog(pad(), log));
    startPad();
    fill('Towns', '10');
    fill('Towns', '20', 'Player 2');
    showResults();
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 10, won: false },
        { name: 'Player 2', score: 20, won: true },
      ],
    ]);
    fill('Towns', '30');
    showResults();
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.edit.mock.calls.at(-1)?.[0]).toMatchObject({
      id: log.log.mock.calls[0]![0].id,
      players: [
        { name: 'Player 1', score: 30, won: true },
        { name: 'Player 2', score: 20, won: false },
      ],
    });
  });
});

describe('a tie', () => {
  const tie = (spec: Partial<CodedPadSpec>, coins: [string, string]) => {
    started(spec);
    fill('Towns', '4');
    fill('Towns', '4', 'Player 2');
    fill('Coins', coins[0]);
    fill('Coins', coins[1], 'Player 2');
    showResults();
  };

  it('is broken as the game says, with a note of how', () => {
    tie({}, ['3', '5']);
    expect(cells('Place')).toEqual(['2nd', '1st']);
    expect(
      screen.getByText('Player 1 and Player 2 tie on 5 points, broken on coins: Player 1 3, Player 2 5.'),
    ).toBeInTheDocument();
  });

  it('is shared when nothing breaks it, both players winning', () => {
    tie({}, ['3', '3']);
    expect(winners()).toEqual(['Player 1', 'Player 2']);
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 win.5 points');
    expect(screen.getByText(/^Player 1 and Player 2 tie on 5 points/)).toHaveTextContent('so they share 1st place');
  });

  it('has no note for a game that says nothing of ties, or before the result', () => {
    tie({ tied: undefined }, ['3', '3']);
    expect(screen.queryByText(/ tie on /)).toBeNull();
    cleanup();
    localStorage.clear();
    tie({}, ['3', '3']);
    fireEvent.click(square('Towns'));
    expect(screen.queryByText(/ tie on /)).toBeNull();
  });
});

describe('New game', () => {
  it('asks first when anything is entered or held, and keeps it all when refused', () => {
    const confirm = confirms(false);
    save({ players: [player(1, 'A'), player(2, 'B')] });
    show();
    fill('Road', '+2', 'B');
    click('New game');
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
    expect(totals()).toEqual(['0', '2']);
    cleanup();
    localStorage.clear();
    started();
    fill('Towns', '0', 'Player 2');
    click('New game');
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('keeps the names, clears the scores, the cards and the result, and asks for the names again', () => {
    confirms(true);
    save({ players: [player(1, 'A', { towns: '3' }), player(2, 'B')] });
    show();
    fill('Road', '+2', 'B');
    showResults();
    click('New game');
    expect(names()).toEqual(['A', 'B']);
    expect(saved()).toEqual({ players: [player(1, 'A'), player(2, 'B')], started: false });
    expect(held()).toEqual({});
    startPad();
    expect(square('Towns', 'A')).toHaveAttribute('aria-pressed', 'true');
    fill('Towns', '1', 'A');
    expect(winners()).toEqual([]);
  });

  it('doesn’t ask when nothing is entered, or what was is emptied again', () => {
    const confirm = confirms(true);
    started();
    fill('Towns', '5');
    press('Delete');
    click('New game');
    expect(confirm).not.toHaveBeenCalled();
    expect(names()).toEqual(FRESH);
  });

  it('starts a new play in the log', () => {
    confirms(true);
    const log = fakeLog();
    render(withPadLog(pad(), log));
    for (let i = 0; i < 2; i++) {
      startPad();
      fill('Towns', '1');
      showResults();
      click('New game');
    }
    expect(new Set(log.log.mock.calls.map(([p]) => p.id)).size).toBe(2);
  });

  it('starts a new play too when the saved game it logged is gone', () => {
    const log = fakeLog();
    for (let i = 0; i < 2; i++) {
      const { unmount } = render(withPadLog(pad(), log));
      startPad();
      fill('Towns', '1');
      showResults();
      unmount();
      localStorage.removeItem(KEY);
    }
    expect(new Set(log.log.mock.calls.map(([p]) => p.id)).size).toBe(2);
  });

  it('keeps the play of a finished game that is opened again', () => {
    const log = fakeLog();
    const { unmount } = render(withPadLog(pad(), log));
    startPad();
    fill('Towns', '1');
    showResults();
    unmount();
    render(withPadLog(pad(), log));
    fill('Towns', '2');
    showResults();
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.edit.mock.calls.at(-1)?.[0].id).toBe(log.log.mock.calls[0]![0].id);
  });
});
