import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import HandsPad from '../components/HandsPad';
import type { HandCondition, HandRuleJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import type { Hands } from '../utils/handScore';
import { EUCHRE, SPADES } from './helpers/handCards';

// components/HandsPad.tsx: the pad's own behaviour, pinned by what it draws and what it saves.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      asked.push(a.title);
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));
const asked: string[] = [];
const fanfare = vi.hoisted(() => vi.fn<() => void>());
vi.mock('../client/tableSound', () => ({ playFanfare: fanfare, unlockSound: () => undefined }));

const KEY = 'gameroom:score:card:g';
// The card's schema allows any number of seats a side, which the type's pairs don't say.
const sides2 = (s: [number[], number[]]) => s;
const own = { sources: [] as never[] };
const cond = (a: HandCondition['a'], cmp: HandCondition['cmp'], b: HandCondition['b']): HandCondition => ({
  a,
  cmp,
  b,
});
const rule = (r: Pick<HandRuleJson, 'for' | 'give'> & Partial<HandRuleJson>): HandRuleJson => ({
  id: 'r',
  when: [],
  counters: [],
  ...own,
  ...r,
});
const card = (over: Partial<Hands>): Hands => ({
  type: 'hands',
  sides: ['Red', 'Blue'],
  seats: null,
  inputs: [],
  rules: [],
  counters: [],
  target: 10,
  rounds: null,
  direction: 'high',
  sources: [{ book: 1, page: 1, quote: 'q' }],
  ...over,
});

// One of each input a hand takes: a pick, a number (to 5) and a tick; the picked side scores the number, doubled when ticked.
const MIX = card({
  inputs: [
    { id: 'p', kind: 'pick', label: 'Who bid?', per: 'hand', min: 0, max: 1 },
    { id: 'n', kind: 'number', label: 'Count', per: 'hand', min: 0, max: 5 },
    { id: 't', kind: 'tick', label: 'Doubled', per: 'hand', min: 0, max: 1 },
  ],
  rules: [
    rule({
      for: 'hand',
      give: [{ to: { pick: 'p' }, points: { op: '*', a: { in: 'n' }, b: { op: '+', a: 1, b: { in: 't' } } } }],
    }),
  ],
});
// Two seats a side's worth: Alice alone against Bob, each with a pick, a number and a tick of their own.
const SEATED = card({
  target: null,
  seats: sides2([[1], [2]]),
  inputs: [
    { id: 'w', kind: 'pick', label: 'Winner', per: 'seat', min: 0, max: 1 },
    { id: 'b', kind: 'number', label: 'Bid', per: 'seat', min: 0, max: 20000 },
    { id: 'd', kind: 'tick', label: 'Dealt', per: 'seat', min: 0, max: 1 },
  ],
  rules: [rule({ for: 'seat', when: [cond({ in: 'd' }, '=', 1)], give: [{ to: 'self', points: { in: 'b' } }] })],
});
const LINES: RuleLine[] = [{ text: 'First to ten wins.', page: 2 }];

const open = (rules: Hands, lines: readonly RuleLine[] = []) =>
  render(
    <MemoryRouter>
      <HandsPad slug="g" rules={rules} ruleLines={() => lines} />
    </MemoryRouter>,
  );
/** Opens the pad and, for a game with no seats on its Start step, starts it with the sides' own names. */
const show = (rules: Hands, lines: readonly RuleLine[] = []) => {
  const shown = open(rules, lines);
  const start = screen.queryByRole('button', { name: 'Start' });
  if (rules.seats === null && start) fireEvent.click(start);
  return shown;
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
const saved = () =>
  JSON.parse(localStorage.getItem(KEY)!) as {
    names: string[];
    rounds: { hand: object; seats: object[] }[];
    started: boolean;
  };
const cards = () =>
  within(screen.getByRole('list', { name: 'Standings' }))
    .getAllByRole('listitem')
    .map((l) => l.textContent);
const scores = () =>
  within(screen.getByRole('list', { name: 'Standings' }))
    .getAllByRole('listitem')
    .map((l) => within(l).getByLabelText(/: /).getAttribute('aria-label'));
const said = () => document.querySelector('[aria-live="polite"]')!.textContent;
const table = () => screen.getByRole('table', { name: 'Scores by hand' });
const cellsOf = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((c) => c.textContent);

beforeEach(() => {
  localStorage.clear();
  asked.length = 0;
  fanfare.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('a card with no seats', () => {
  it('names the two partnerships before the first hand, as the card names them', () => {
    open(MIX);
    expect(screen.getByRole('region', { name: 'Partnerships' })).toBeInTheDocument();
    for (const [n, side] of [
      [1, 'Red'],
      [2, 'Blue'],
    ] as const)
      expect(screen.getByRole('textbox', { name: `Partnership ${n} name` })).toHaveAttribute('placeholder', side);
    expect(saved()).toEqual({ names: ['Red', 'Blue'], rounds: [], started: false });
    press('Start');
    expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
    expect(scores()).toEqual(['Red: 0', 'Blue: 0']);
    expect(saved()).toEqual({ names: ['Red', 'Blue'], rounds: [], started: true });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('calls the sides by the names typed, and by the card’s where one is left blank', () => {
    open(MIX);
    const boxes = screen.getAllByRole('textbox');
    fireEvent.change(boxes[0]!, { target: { value: 'Ana & Cy' } });
    fireEvent.change(boxes[1]!, { target: { value: '  ' } });
    press('Start');
    expect(scores()).toEqual(['Ana & Cy: 0', 'Blue: 0']);
    expect(
      within(screen.getByRole('group', { name: 'Who bid?' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Ana & Cy', 'Blue']);
  });

  it('asks a pick as a group of the sides, a number in a box labelled for it and a tick in a checkbox', () => {
    show(MIX);
    const group = screen.getByRole('group', { name: 'Who bid?' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
    ).toEqual([
      ['Red', 'false'],
      ['Blue', 'false'],
    ]);
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(null);
    expect(screen.getByRole('checkbox', { name: 'Doubled' })).not.toBeChecked();
    // No label above a pick's group beyond the group's own name, and none for a tick.
    expect(screen.getAllByText('Who bid?')).toHaveLength(1);
    expect(screen.getAllByText('Doubled')).toHaveLength(1);
  });

  it('holds Add until the pick and the number are in, a tick needing nothing', () => {
    show(MIX);
    const add = () => screen.getByRole('button', { name: 'Add hand 1' });
    expect(add()).toBeDisabled();
    press('Blue');
    expect(add()).toBeDisabled();
    type('Count', '2');
    expect(add()).toBeEnabled();
    type('Count', '');
    expect(add()).toBeDisabled();
    type('Count', '0');
    expect(add()).toBeEnabled();
  });

  it('shows the picked side pressed, and one at a time', () => {
    show(MIX);
    press('Blue');
    const pressed = () =>
      within(screen.getByRole('group', { name: 'Who bid?' }))
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-pressed'));
    expect(pressed()).toEqual(['false', 'true']);
    press('Red');
    expect(pressed()).toEqual(['true', 'false']);
  });

  it('scores the hand, saves it as numbers and clears the form for the next', () => {
    show(MIX);
    press('Blue');
    type('Count', '3');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Doubled' }));
    press('Add hand 1');
    expect(scores()).toEqual(['Red: 0', 'Blue: 6']);
    expect(saved().rounds).toEqual([{ hand: { p: 1, n: 3, t: 1 }, seats: [] }]);
    expect(said()).toBe('Hand 1 added.');
    expect(screen.getByRole('heading', { name: 'Hand 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add hand 2' })).toBeDisabled();
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(null);
    expect(screen.getByRole('checkbox', { name: 'Doubled' })).not.toBeChecked();
    expect(within(screen.getByRole('group', { name: 'Who bid?' })).getAllByRole('button')[1]).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('saves an unticked tick as 0, and a tick put back as 0 too', () => {
    show(MIX);
    press('Red');
    type('Count', '1');
    press('Add hand 1');
    press('Red');
    type('Count', '1');
    const tick = screen.getByRole('checkbox', { name: 'Doubled' });
    fireEvent.click(tick);
    expect(tick).toBeChecked();
    fireEvent.click(tick);
    expect(tick).not.toBeChecked();
    press('Add hand 2');
    expect(saved().rounds.map((r) => r.hand)).toEqual([
      { p: 0, n: 1, t: 0 },
      { p: 0, n: 1, t: 0 },
    ]);
    expect(scores()).toEqual(['Red: 2', 'Blue: 0']);
  });

  it('keeps a number to what the input allows, and to no less than 0', () => {
    show(MIX);
    type('Count', '99');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(5);
    type('Count', '-4');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(0);
    type('Count', '4');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(4);
  });

  it('keeps a number to 9999 whatever a larger input allows', () => {
    const big = card({
      inputs: [{ id: 'n', kind: 'number', label: 'Count', per: 'hand', min: 0, max: 20000 }],
      rules: [rule({ for: 'hand', give: [{ to: { pick: 'n' }, points: 0 }] })],
    });
    show(big);
    type('Count', '123456');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(9999);
    type('Count', '9998');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(9998);
  });

  it('draws the hands so far in a table of the sides, with its totals', () => {
    show(MIX);
    press('Red');
    type('Count', '2');
    press('Add hand 1');
    press('Blue');
    type('Count', '4');
    press('Add hand 2');
    const t = within(table());
    expect(t.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Hand', 'Red', 'Blue']);
    const rows = t.getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(cellsOf(rows[1]!)).toEqual(['2', '0']);
    expect(cellsOf(rows[2]!)).toEqual(['0', '4']);
    expect(cellsOf(rows[3]!)).toEqual(['2', '4']);
    expect(t.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Fix hand 1', 'Fix hand 2']);
  });

  it('shows a score below zero with a true minus', () => {
    const neg = card({
      inputs: [{ id: 'p', kind: 'pick', label: 'Who?', per: 'hand', min: 0, max: 1 }],
      rules: [rule({ for: 'hand', give: [{ to: { pick: 'p' }, points: -3 }] })],
      target: 100,
    });
    show(neg);
    press('Red');
    press('Add hand 1');
    expect(cards()[0]).toContain('\u22123');
    expect(cellsOf(within(table()).getAllByRole('row')[1]!)).toEqual(['\u22123', '0']);
  });

  it('starts fresh from a save it can not read, or one for another number of seats', () => {
    for (const bad of ['not json', '{"names":["A"],"rounds":[],"started":true}', 'null', '5']) {
      localStorage.setItem(KEY, bad);
      const { unmount } = show(MIX);
      expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
      expect(scores()).toEqual(['Red: 0', 'Blue: 0']);
      unmount();
    }
  });

  it('opens a saved game with its hands, and goes on from them', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ names: ['Red', 'Blue'], rounds: [{ hand: { p: 0, n: 2, t: 0 }, seats: [] }], started: false }),
    );
    show(MIX);
    expect(scores()).toEqual(['Red: 2', 'Blue: 0']);
    expect(screen.getByRole('heading', { name: 'Hand 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo last hand' })).toBeInTheDocument();
  });
});

describe('when the game is over', () => {
  const play = (side: string, n: string) => {
    press(side);
    type('Count', n);
    press(/^Add hand/);
  };

  it('ends on the hand that reaches the target, crowns the side and saves the hands', () => {
    show(card({ ...MIX, target: 5 }), LINES);
    play('Red', '4');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Hand 2' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(document.querySelectorAll('.sc-win')).toHaveLength(0);
    play('Blue', '5');
    expect(screen.getByRole('status')).toHaveTextContent('Blue wins.5 pts');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(1);
    expect(screen.getAllByRole('listitem')[0]!.querySelector('.sc-win')).toBeNull();
    expect(screen.getAllByRole('listitem')[1]!.firstElementChild).toHaveClass('sc-win');
    // The form and the rules are gone, and New game stands alone with the table.
    expect(screen.queryByRole('heading', { name: /Hand \d/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add hand/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo last hand' })).toBeInTheDocument();
    expect(saved().rounds).toHaveLength(2);
  });

  it('ends on a total just at the target, not under it', () => {
    show(card({ ...MIX, target: 5 }));
    play('Red', '5');
    expect(screen.getByRole('status')).toHaveTextContent('Red wins.');
  });

  it('names both sides when they reach it together', () => {
    const both = card({
      ...MIX,
      target: 3,
      rules: [
        rule({
          for: 'hand',
          give: [
            { to: { pick: 'p' }, points: { in: 'n' } },
            { to: { otherThan: 'p' }, points: { in: 'n' } },
          ],
        }),
      ],
    });
    show(both);
    play('Red', '4');
    expect(screen.getByRole('status')).toHaveTextContent('Red and Blue tie for the win.4 pts');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(2);
  });

  it('ends after its set hands whatever the target, and not before', () => {
    show(card({ ...MIX, rounds: 2, target: 1 }));
    play('Red', '4');
    expect(screen.queryByRole('status')).toBeNull();
    play('Blue', '2');
    expect(screen.getByRole('status')).toHaveTextContent('Red wins.4 pts');
  });

  it('never ends by itself with neither a target nor a set number of hands', () => {
    show(card({ ...MIX, target: null, rounds: null }));
    play('Red', '5');
    play('Red', '5');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Hand 3' })).toBeInTheDocument();
  });

  it('is not over before a hand is in, even for a target of zero', () => {
    show(card({ ...MIX, target: 0 }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
  });

  it('crowns the lowest total where the lower score wins', () => {
    show(card({ ...MIX, rounds: 1, direction: 'low' }));
    play('Red', '3');
    expect(screen.getByRole('status')).toHaveTextContent('Blue wins.0 pts');
  });

  it('crowns the highest total where the higher score wins', () => {
    show(card({ ...MIX, rounds: 1 }));
    play('Red', '3');
    expect(screen.getByRole('status')).toHaveTextContent('Red wins.3 pts');
  });

  it('shows a winning total below zero with a true minus', () => {
    const neg = card({
      inputs: [{ id: 'p', kind: 'pick', label: 'Who?', per: 'hand', min: 0, max: 1 }],
      rules: [
        rule({
          for: 'hand',
          give: [
            { to: { pick: 'p' }, points: -3 },
            { to: { otherThan: 'p' }, points: -8 },
          ],
        }),
      ],
      rounds: 1,
    });
    show(neg);
    press('Red');
    press('Add hand 1');
    expect(screen.getByRole('status')).toHaveTextContent('Red wins.\u22123 pts');
  });

  it('opens a finished hand to fix, with the form back and the banner away', () => {
    show(card({ ...MIX, rounds: 1 }), LINES);
    play('Red', '3');
    press('Fix hand 1');
    expect(screen.getByRole('heading', { name: 'Fix hand 1' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelectorAll('.sc-win')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('shows the rules again once a finished hand is taken back', () => {
    show(card({ ...MIX, rounds: 1 }), LINES);
    play('Red', '3');
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
    press('Undo last hand');
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('fixing, deleting and taking back a hand', () => {
  const two = () => {
    show(MIX);
    press('Red');
    type('Count', '2');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Doubled' }));
    press('Add hand 1');
    press('Blue');
    type('Count', '3');
    press('Add hand 2');
  };

  it('opens a hand with what it held, and saves the fix in place', () => {
    two();
    press('Fix hand 1');
    expect(said()).toBe('Editing hand 1.');
    expect(screen.getByRole('heading', { name: 'Fix hand 1' })).toHaveFocus();
    const group = within(screen.getByRole('group', { name: 'Who bid?' })).getAllByRole('button');
    expect(group.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(2);
    expect(screen.getByRole('checkbox', { name: 'Doubled' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add hand/ })).toBeNull();
    type('Count', '5');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Doubled' }));
    press('Save');
    expect(said()).toBe('Hand 1 saved.');
    expect(scores()).toEqual(['Red: 5', 'Blue: 3']);
    expect(saved().rounds.map((r) => r.hand)).toEqual([
      { p: 0, n: 5, t: 0 },
      { p: 1, n: 3, t: 0 },
    ]);
    expect(screen.getByRole('heading', { name: 'Hand 3' })).toBeInTheDocument();
  });

  it('opens a hand whose numbers are zero as zero, not empty', () => {
    show(MIX);
    press('Red');
    type('Count', '0');
    press('Add hand 1');
    press('Fix hand 1');
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(0);
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('marks the row being fixed, and Cancel leaves everything as it was', () => {
    two();
    press('Fix hand 2');
    press('Cancel');
    expect(said()).toBe('');
    expect(screen.getByRole('heading', { name: 'Hand 3' })).toBeInTheDocument();
    expect(scores()).toEqual(['Red: 4', 'Blue: 3']);
    expect(screen.getByRole('button', { name: 'Add hand 3' })).toBeDisabled();
  });

  it('deletes a hand after asking, and says so', () => {
    two();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('Fix hand 1');
    press('Delete');
    expect(asked).toEqual(['Delete hand 1?']);
    expect(said()).toBe('Hand 1 deleted.');
    expect(scores()).toEqual(['Red: 0', 'Blue: 3']);
    expect(saved().rounds).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Hand 2' })).toBeInTheDocument();
  });

  it('keeps a hand when the delete is declined', () => {
    two();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    press('Fix hand 2');
    press('Delete');
    expect(asked).toEqual(['Delete hand 2?']);
    expect(saved().rounds).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Fix hand 2' })).toBeInTheDocument();
  });

  it('takes the last hand back into the form, with what it held', () => {
    two();
    press('Undo last hand');
    expect(said()).toBe('Hand 2 taken back.');
    expect(scores()).toEqual(['Red: 4', 'Blue: 0']);
    expect(saved().rounds).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Hand 2' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Who bid?' }))
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-pressed')),
    ).toEqual(['false', 'true']);
    expect(screen.getByRole('spinbutton', { name: 'Count' })).toHaveValue(3);
    expect(screen.getByRole('checkbox', { name: 'Doubled' })).not.toBeChecked();
  });

  it('has no Undo while a hand is being fixed', () => {
    two();
    press('Fix hand 1');
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    press('Cancel');
    expect(screen.getByRole('button', { name: 'Undo last hand' })).toBeInTheDocument();
  });
});

describe('New game', () => {
  it('goes back to the partnerships with no hands, asking nothing', () => {
    show(MIX);
    press('New game');
    expect(asked).toEqual([]);
    expect(screen.getByRole('region', { name: 'Partnerships' })).toBeInTheDocument();
  });

  it('asks first when there are hands, and clears them', () => {
    show(MIX);
    press('Red');
    type('Count', '2');
    press('Add hand 1');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    press('New game');
    expect(asked).toEqual(['Start a new game?']);
    expect(saved().rounds).toHaveLength(1);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    expect(saved()).toEqual({ names: ['Red', 'Blue'], rounds: [], started: false });
    press('Start');
    expect(scores()).toEqual(['Red: 0', 'Blue: 0']);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('with seats, goes back to the players with their names kept', () => {
    show(SPADES);
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Ann' } });
    press('Start');
    press('New game');
    // Start remembered Ann (#626), so each box now offers her: a combobox.
    expect(screen.getAllByRole('combobox')).toHaveLength(4);
    expect(screen.getAllByRole('combobox')[0]).toHaveValue('Ann');
    expect(saved()).toEqual({ names: ['Ann', 'Player 2', 'Player 3', 'Player 4'], rounds: [], started: false });
  });
});

describe('a card with seats', () => {
  it('asks for the names first, as many as there are seats, with no way to add or remove one', () => {
    show(SPADES, LINES);
    expect(screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value)).toEqual([
      'Player 1',
      'Player 2',
      'Player 3',
      'Player 4',
    ]);
    expect(screen.queryByRole('button', { name: /add player/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /remove/i })).toBeNull();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(saved().started).toBe(false);
  });

  it('starts on Start, and saves it with the names typed', () => {
    show(SPADES);
    fireEvent.change(screen.getAllByRole('textbox')[1]!, { target: { value: 'Bea' } });
    press('Start');
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    expect(saved()).toEqual({ names: ['Player 1', 'Bea', 'Player 3', 'Player 4'], rounds: [], started: true });
  });

  it('puts each side’s players on it, by the card’s seats, trimming names and filling blanks', () => {
    show(SPADES);
    const boxes = screen.getAllByRole('textbox');
    fireEvent.change(boxes[0]!, { target: { value: '  Ann ' } });
    fireEvent.change(boxes[1]!, { target: { value: '   ' } });
    fireEvent.change(boxes[2]!, { target: { value: 'Cy' } });
    press('Start');
    expect(scores()).toEqual(['Ann & Cy: 0', 'Player 2 & Player 4: 0']);
    expect(screen.getByRole('spinbutton', { name: 'Ann bid' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Player 2 bid' })).toBeInTheDocument();
    expect(saved().names).toEqual(['  Ann ', '   ', 'Cy', 'Player 4']);
  });

  it('asks several numbers in one row a seat, under a head for each, in the card’s order', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['A', 'B', 'C', 'D'], rounds: [], started: true }));
    show(SPADES);
    const boxes = screen.getAllByRole('spinbutton');
    const labels = boxes.map(
      (box) => document.querySelector(`label[for="${box.id}"]`)?.textContent ?? box.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['A bid', 'A tricks', 'B bid', 'B tricks', 'C bid', 'C tricks', 'D bid', 'D tricks']);
    expect(screen.getAllByText('Bid')).toHaveLength(1);
    expect(screen.getAllByText('Tricks')).toHaveLength(1);
  });

  it('holds Add until every seat has every number, and takes a number into its own seat', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['A', 'B', 'C', 'D'], rounds: [], started: true }));
    show(SPADES);
    const add = () => screen.getByRole('button', { name: 'Add hand 1' });
    for (const n of ['A', 'B', 'C']) {
      type(`${n} bid`, '1');
      type(`${n} tricks`, '1');
    }
    type('D bid', '1');
    expect(add()).toBeDisabled();
    type('D tricks', '1');
    expect(add()).toBeEnabled();
    type('B bid', '');
    expect(add()).toBeDisabled();
    expect(screen.getByRole('spinbutton', { name: 'A bid' })).toHaveValue(1);
    type('B bid', '7');
    press(/^Add hand 1/);
    expect(saved().rounds[0]!.seats).toEqual([
      { bid: 1, tricks: 1 },
      { bid: 7, tricks: 1 },
      { bid: 1, tricks: 1 },
      { bid: 1, tricks: 1 },
    ]);
  });

  it('shows the counters under each side, and carries them from hand to hand', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['A', 'B', 'C', 'D'], rounds: [], started: true }));
    show(SPADES);
    expect(cards()).toEqual(['A & C0 bags 0', 'B & D0 bags 0']);
    const hand = (bids: number[], tricks: number[]) => {
      bids.forEach((b, i) => type(`${'ABCD'[i]} bid`, String(b)));
      tricks.forEach((t, i) => type(`${'ABCD'[i]} tricks`, String(t)));
      press(/^Add hand/);
    };
    // A and C bid 5, took 8: three bags. B and D bid 7, took 7.
    hand([2, 3, 3, 4], [4, 3, 4, 4]);
    expect(cards()).toEqual(['A & C3 bags 53', 'B & D0 bags 70']);
    hand([2, 3, 3, 4], [4, 3, 4, 4]);
    expect(cards()).toEqual(['A & C6 bags 106', 'B & D0 bags 140']);
  });

  it('draws two counters on one line, a counter the carry lacks as 0', () => {
    const two = {
      ...EUCHRE,
      counters: [
        { id: 'a', label: 'Alpha', at: 5, points: 1 },
        { id: 'b', label: 'Beta', at: 5, points: 1 },
      ],
    };
    show(two);
    expect(cards()).toEqual(['Team 10 alpha, 0 beta 0', 'Team 20 alpha, 0 beta 0']);
  });
});

describe('a card with a pick, a number and a tick for each seat', () => {
  const names = ['Al', 'Bo'];
  const winners = () => names.map((n) => screen.getByRole('group', { name: `${n}: winner` }));
  const begin = () => {
    localStorage.setItem(KEY, JSON.stringify({ names, rounds: [], started: true }));
    show(SEATED);
  };

  it('asks a tick as a checkbox named for the seat and a pick as a group of the sides, for each seat', () => {
    begin();
    expect(screen.getByRole('checkbox', { name: 'Al: dealt' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Bo: dealt' })).toBeInTheDocument();
    expect(screen.getAllByText('Al: dealt')).toHaveLength(1);
    const groups = winners();
    expect(groups).toHaveLength(2);
    expect(
      within(groups[0]!)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Al', 'Bo']);
    expect(screen.getAllByText('Al: winner')).toHaveLength(1);
    expect(screen.getByRole('spinbutton', { name: 'Al: bid' })).toBeInTheDocument();
  });

  it('keeps each seat’s answer to itself, and saves them in the seat’s own record', () => {
    begin();
    const groups = winners();
    fireEvent.click(within(groups[0]!).getByRole('button', { name: 'Bo' }));
    fireEvent.click(within(groups[1]!).getByRole('button', { name: 'Al' }));
    expect(
      within(groups[0]!)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-pressed')),
    ).toEqual(['false', 'true']);
    expect(
      within(groups[1]!)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-pressed')),
    ).toEqual(['true', 'false']);
    type('Al: bid', '4');
    type('Bo: bid', '6');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bo: dealt' }));
    expect(screen.getByRole('checkbox', { name: 'Al: dealt' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Bo: dealt' })).toBeChecked();
    press('Add hand 1');
    expect(saved().rounds).toEqual([
      {
        hand: {},
        seats: [
          { w: 1, b: 4, d: 0 },
          { w: 0, b: 6, d: 1 },
        ],
      },
    ]);
    expect(scores()).toEqual(['Al: 0', 'Bo: 6']);
  });

  it('holds Add until every seat has picked and bid', () => {
    begin();
    const groups = winners();
    type('Al: bid', '1');
    type('Bo: bid', '1');
    fireEvent.click(within(groups[0]!).getByRole('button', { name: 'Al' }));
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeDisabled();
    fireEvent.click(within(groups[1]!).getByRole('button', { name: 'Al' }));
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeEnabled();
  });

  it('opens a hand with every seat’s own answers, and keeps a number to 9999', () => {
    begin();
    const groups = winners();
    fireEvent.click(within(groups[0]!).getByRole('button', { name: 'Bo' }));
    fireEvent.click(within(groups[1]!).getByRole('button', { name: 'Bo' }));
    type('Al: bid', '99999');
    expect(screen.getByRole('spinbutton', { name: 'Al: bid' })).toHaveValue(9999);
    type('Bo: bid', '0');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Al: dealt' }));
    press('Add hand 1');
    expect(scores()).toEqual(['Al: 9999', 'Bo: 0']);
    press('Fix hand 1');
    expect(screen.getByRole('spinbutton', { name: 'Al: bid' })).toHaveValue(9999);
    expect(screen.getByRole('spinbutton', { name: 'Bo: bid' })).toHaveValue(0);
    expect(screen.getByRole('checkbox', { name: 'Al: dealt' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Bo: dealt' })).not.toBeChecked();
    for (const g of winners())
      expect(within(g).getByRole('button', { name: 'Bo' })).toHaveAttribute('aria-pressed', 'true');
    press('Cancel');
    expect(screen.getByRole('spinbutton', { name: 'Al: bid' })).toHaveValue(null);
    expect(screen.getByRole('checkbox', { name: 'Al: dealt' })).not.toBeChecked();
  });

  it('fills the form’s seats with blanks for a card whose saved game has fewer entries', () => {
    begin();
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
  });
});

describe('a card with both kinds of input', () => {
  const BOTH = card({
    seats: sides2([[1], [2]]),
    inputs: [
      { id: 'h', kind: 'number', label: 'Pot', per: 'hand', min: 0, max: 9 },
      { id: 's', kind: 'number', label: 'Own', per: 'seat', min: 0, max: 9 },
    ],
    rules: [
      rule({
        for: 'side',
        give: [{ to: 'self', points: { op: '+', a: { in: 'h' }, b: { sum: 's' } } }],
      }),
    ],
  });
  it('asks the hand’s inputs first and then the seats’, and keeps them apart in the entry', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['Al', 'Bo'], rounds: [], started: true }));
    show(BOTH);
    expect(Array.from(document.querySelectorAll('label')).map((l) => l.textContent)).toEqual([
      'Pot',
      'Al: own',
      'Bo: own',
    ]);
    type('Pot', '1');
    type('Al: own', '2');
    type('Bo: own', '3');
    press('Add hand 1');
    expect(saved().rounds).toEqual([{ hand: { h: 1 }, seats: [{ s: 2 }, { s: 3 }] }]);
    expect(scores()).toEqual(['Al: 3', 'Bo: 4']);
  });
});

describe('the rules card', () => {
  it('stays under the form while the game runs, and is not drawn for a card with no lines', () => {
    show(MIX, LINES);
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(screen.getByText('First to ten wins.')).toBeInTheDocument();
  });
  it('is left out with no lines', () => {
    show(MIX, []);
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });
});

describe('the fanfare', () => {
  it('plays once as the winning hand is added, and not before', () => {
    show(card({ ...MIX, target: 3 }));
    press('Red');
    type('Count', '2');
    press('Add hand 1');
    expect(fanfare).not.toHaveBeenCalled();
    press('Blue');
    type('Count', '3');
    press('Add hand 2');
    expect(fanfare).toHaveBeenCalledTimes(1);
  });

  it('plays again as the result comes back after a hand was opened to fix and left, as the banner does', () => {
    show(card({ ...MIX, target: 3 }));
    press('Blue');
    type('Count', '3');
    press('Add hand 1');
    press('Fix hand 1');
    expect(screen.queryByRole('status')).toBeNull();
    expect(fanfare).toHaveBeenCalledTimes(1);
    press('Cancel');
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(fanfare).toHaveBeenCalledTimes(2);
  });

  it('does not play for a game that was over when the page opened', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ names: ['Red', 'Blue'], rounds: [{ hand: { p: 0, n: 5, t: 0 }, seats: [] }], started: true }),
    );
    show(card({ ...MIX, target: 3 }));
    expect(screen.getByRole('status')).toHaveTextContent('Red wins.5 pts');
    expect(fanfare).not.toHaveBeenCalled();
  });
});

describe('where the form takes the eye while a hand is fixed', () => {
  it('scrolls the heading to the top of the screen and focuses it without scrolling', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      show(MIX);
      expect(scroll).not.toHaveBeenCalled();
      press('Red');
      type('Count', '1');
      press('Add hand 1');
      expect(scroll).not.toHaveBeenCalled();
      press('Fix hand 1');
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll).toHaveBeenCalledWith({ block: 'start' });
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
      expect(focus.mock.contexts.at(-1)).toBe(screen.getByRole('heading', { name: 'Fix hand 1' }));
    } finally {
      // jsdom has none of its own.
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

describe('the counters line', () => {
  it('is not drawn for a card with no counters', () => {
    show(MIX);
    expect(document.querySelector('section[aria-label="Standings"] .text-text3')).toBeNull();
    expect(cards()).toEqual(['Red 0', 'Blue 0']);
  });
});
