import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import HandsPad from '../components/HandsPad';
import { TEAM_TEXT } from '../components/timerClasses';
import { EUCHRE, SPADES } from './helpers/handCards';
import { fakeLog, savedPlayers, withPadLog } from './helpers/padLog';
import { buttonIn } from './helpers/buttons';

// HandsPad (#575) for `hands` cards, with Euchre's and Spades' (as utils/handScore.ts is
// tested).

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

const KEY = 'gameroom:score:card:euchre';
const show = (rules = EUCHRE) => {
  const shown = render(
    <MemoryRouter>
      <HandsPad slug="euchre" rules={rules} ruleLines={() => []} />
    </MemoryRouter>,
  );
  // With no seats the pad names its two partnerships first.
  const start = screen.queryByRole('button', { name: 'Start' });
  if (rules.seats === null && start) fireEvent.click(start);
  return shown;
};
const press = (name: string | RegExp) => fireEvent.click(buttonIn(document, name));
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name, { selector: 'input' }), { target: { value } });
const totals = () =>
  within(screen.getByLabelText('Standings', { selector: 'ul, ol' }))
    .getAllByRole('listitem')
    .map((l) => l.textContent);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Euchre, a game with no seats', () => {
  it('names two partnerships, and scores who chose trump by the tricks they took', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Hand 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add hand 1/ })).toBeDisabled();
    press('Team 1');
    type('Tricks they took', '3');
    press(/^Add hand 1/);
    expect(totals()[0]).toContain('1');
    press('Team 2');
    type('Tricks they took', '2');
    press(/^Add hand 2/);
    // Team 2 chose trump and took two tricks: euchred, two points to Team 1.
    expect(totals()[0]).toContain('3');
  });

  it('waits for a number at its smallest or more, as the card says', () => {
    show({
      ...EUCHRE,
      inputs: EUCHRE.inputs.map((i) => (i.id === 'tricks' ? { ...i, min: 2 } : i)),
    });
    press('Team 1');
    expect(screen.getByRole('button', { name: /^Add hand 1/ })).toBeDisabled();
    type('Tricks they took', '1');
    expect(screen.getByRole('button', { name: /^Add hand 1/ })).toBeDisabled();
    type('Tricks they took', '2');
    expect(screen.getByRole('button', { name: /^Add hand 1/ })).toBeEnabled();
  });

  it('waits for a number even when the card allows none, a zero being an answer', () => {
    show();
    press('Team 1');
    expect(screen.getByRole('button', { name: /^Add hand 1/ })).toBeDisabled();
    type('Tricks they took', '0');
    expect(screen.getByRole('button', { name: /^Add hand 1/ })).toBeEnabled();
  });

  it('gives a march of five tricks two points, and four when one of them went alone', () => {
    show();
    press('Team 2');
    type('Tricks they took', '5');
    fireEvent.click(screen.getByRole('checkbox', { name: /went alone/ }));
    press(/^Add hand 1/);
    expect(totals()[1]).toContain('4');
  });

  it('ends at the target and keeps the game, and New game starts it again', () => {
    show();
    for (let i = 0; i < 5; i++) {
      press('Team 1');
      type('Tricks they took', '5');
      press(/^Add hand/);
    }
    expect(screen.getByText('Team 1 wins.')).toBeInTheDocument();
    expect((JSON.parse(localStorage.getItem(KEY)!) as { rounds: unknown[] }).rounds).toHaveLength(5);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    press('Start');
    expect(screen.getByText('Hand 1', { selector: 'h1, h2, h3, h4' })).toBeInTheDocument();
  });

  it('takes the last hand back with Undo', () => {
    show();
    press('Team 1');
    type('Tricks they took', '3');
    press(/^Add hand 1/);
    press('Undo last hand');
    expect(screen.getByRole('spinbutton', { name: 'Tricks they took' })).toHaveValue(3);
    expect(totals()[0]).toContain('0');
  });

  it('opens a hand to fix, and saves it in place', () => {
    show();
    press('Team 1');
    type('Tricks they took', '3');
    press(/^Add hand 1/);
    press('Fix hand 1');
    expect(screen.getByRole('spinbutton', { name: 'Tricks they took' })).toHaveValue(3);
    type('Tricks they took', '5');
    press('Save');
    expect(totals()[0]).toContain('2');
  });
});

describe('Spades, a game with four seats and bags', () => {
  const start = () => {
    show(SPADES);
    press('Start');
  };

  it('asks for the players first, then a bid and the tricks for each seat', () => {
    show(SPADES);
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    press('Start');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(8);
    for (const box of screen.getAllByRole('spinbutton')) expect(box).toHaveClass('w-11');
  });

  it('scores each partnership from its seats and shows its bags', () => {
    start();
    const seat = (n: number, bid: string, took: string) => {
      type(`Player ${n} bid`, bid);
      type(`Player ${n} tricks`, took);
    };
    seat(1, '3', '4');
    seat(3, '2', '2');
    seat(2, '4', '3');
    seat(4, '3', '4');
    press(/^Add hand 1/);
    // Players 1 and 3 bid 5, took 6: 51 and a bag. Players 2 and 4 bid 7, took 7: 70.
    expect(totals()[0]).toContain('51');
    expect(totals()[0]).toContain('1');
    expect(totals()[1]).toContain('70');
  });

  it('starts fresh from a save it can not read', () => {
    localStorage.setItem('gameroom:score:card:euchre', '{"names":"x"}');
    start();
    expect(screen.getAllByRole('spinbutton')).toHaveLength(8);
    for (const box of screen.getAllByRole('spinbutton')) expect(box).toHaveClass('w-11');
  });
});

describe('the play log (#627)', () => {
  it('saves each side with its total and the winner, once the game is over', () => {
    const log = fakeLog();
    render(
      withPadLog(
        <MemoryRouter>
          <HandsPad slug="euchre" rules={EUCHRE} ruleLines={() => []} />
        </MemoryRouter>,
        log,
      ),
    );
    press('Start');
    for (let i = 0; i < 5; i++) {
      press('Team 1');
      type('Tricks they took', '5');
      press(/^Add hand/);
    }
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Team 1', score: 10, won: true },
        { name: 'Team 2', score: 0, won: false },
      ],
    ]);
  });

  it('saves each player of a side of seats with the side’s total', () => {
    const log = fakeLog();
    render(
      withPadLog(
        <MemoryRouter>
          <HandsPad slug="spades" rules={{ ...SPADES, target: 50 }} ruleLines={() => []} />
        </MemoryRouter>,
        log,
      ),
    );
    press('Start');
    const seat = (n: number, bid: string, took: string) => {
      type(`Player ${n} bid`, bid);
      type(`Player ${n} tricks`, took);
    };
    seat(1, '3', '4');
    seat(3, '2', '2');
    seat(2, '4', '3');
    seat(4, '3', '4');
    press(/^Add hand 1/);
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 51, won: false },
        { name: 'Player 3', score: 51, won: false },
        { name: 'Player 2', score: 70, won: true },
        { name: 'Player 4', score: 70, won: true },
      ],
    ]);
  });
});

describe('the Scoring Rules of a hands pad', () => {
  it.each([
    ['four, where the card seats them', 4, SPADES],
    ['no count, where it only names the sides', null, EUCHRE],
  ])('are asked for %s', (_, count, rules) => {
    localStorage.clear();
    const ruleLines = vi.fn(() => []);
    render(
      <MemoryRouter>
        <HandsPad slug="euchre" rules={rules} ruleLines={ruleLines} />
      </MemoryRouter>,
    );
    expect(ruleLines).toHaveBeenLastCalledWith(count);
  });
});

describe('inputs drawn as buttons, and a total a hand should add to', () => {
  const rules = {
    ...SPADES,
    inputs: SPADES.inputs.map((i) => (i.id === 'tricks' ? { ...i, total: 13 } : i)),
  };

  it('says so once every number is in and they do not add up, and lets the hand be added', () => {
    show(rules);
    press('Start');
    for (const n of [1, 2, 3, 4]) {
      type(`Player ${n} bid`, '3');
      type(`Player ${n} tricks`, '3');
    }
    expect(screen.getByText('The tricks add up to 12. A hand has 13.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add hand 1' })).toBeEnabled();
    type('Player 4 tricks', '4');
    expect(screen.queryByText(/A hand has 13/)).toBeNull();
  });

  it('draws a number with buttons as one button for each, smallest to largest', () => {
    show({ ...EUCHRE, inputs: EUCHRE.inputs.map((i) => (i.id === 'tricks' ? { ...i, buttons: true } : i)) });
    const group = screen.getByRole('group', { name: 'Tricks they took' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['0', '1', '2', '3', '4', '5']);
    press('Team 1');
    fireEvent.click(within(group).getByRole('button', { name: '5' }));
    press('Add hand 1');
    expect(totals()[0]).toContain('2');
  });

  it('says one bag as one', () => {
    show(SPADES);
    press('Start');
    const seat = (n: number, bid: string, took: string) => {
      type(`Player ${n} bid`, bid);
      type(`Player ${n} tricks`, took);
    };
    seat(1, '3', '4');
    seat(3, '2', '2');
    seat(2, '4', '3');
    seat(4, '3', '4');
    press('Add hand 1');
    expect(totals()[0]).toContain('1 bag');
    expect(totals()[0]).not.toContain('1 bags');
  });
});

describe('what a card’s inputs look like', () => {
  const seatless = (over: Partial<typeof EUCHRE>) => ({ ...EUCHRE, ...over });
  const [makers, tricks, alone] = EUCHRE.inputs;

  it('warns about a hand-wide number that does not add to its total, and only once it is all in', () => {
    show(seatless({ inputs: [makers!, { ...tricks!, total: 5 }, alone!] }));
    type('Tricks they took', '3');
    expect(screen.queryByRole('status')).toBeNull();
    press('Team 1');
    expect(screen.getByRole('status')).toHaveTextContent('The tricks they took add up to 3. A hand has 5.');
    type('Tricks they took', '5');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('draws buttons from the smallest the card allows, and each side in its colour', () => {
    show(seatless({ inputs: [makers!, { ...tricks!, min: 2, buttons: true }, alone!] }));
    expect(
      within(screen.getByRole('group', { name: 'Tricks they took' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2', '3', '4', '5']);
    const sides = within(screen.getByRole('group', { name: 'Who chose trump?' })).getAllByRole('button');
    sides.forEach((b, i) => expect(b.firstElementChild).toHaveClass(TEAM_TEXT[i]!));
  });

  it('says one of a counter by dropping its last s alone', () => {
    const { unmount } = show(seatless({ counters: [{ id: 'c', label: 'Stars', at: 9, points: 1 }] }));
    expect(totals()[0]).toContain('0 stars');
    unmount();
    show({
      ...SPADES,
      counters: SPADES.counters.map((c) => ({ ...c, label: 'Sandbags' })),
    });
    press('Start');
    const seat = (n: number, bid: string, took: string) => {
      type(`Player ${n} bid`, bid);
      type(`Player ${n} tricks`, took);
    };
    seat(1, '3', '4');
    seat(3, '2', '2');
    seat(2, '4', '3');
    seat(4, '3', '4');
    press('Add hand 1');
    expect(screen.getAllByText('1 sandbag')).toHaveLength(1);
  });

  it('lines the bid and tricks up in columns, with a tick still drawn under the table', () => {
    show({
      ...SPADES,
      inputs: [...SPADES.inputs, { id: 'blind', kind: 'tick', label: 'Blind', per: 'seat', min: 0, max: 1 }],
    });
    press('Start');
    expect(screen.getByText('Bid').parentElement).toHaveStyle({ gridTemplateColumns: 'minmax(0,1fr) 44px 44px' });
    expect(screen.getAllByRole('checkbox', { name: /: blind$/ })).toHaveLength(4);
    expect(screen.getAllByRole('spinbutton')).toHaveLength(8);
    for (const box of screen.getAllByRole('spinbutton')) expect(box).toHaveClass('w-11');
  });

  it('keeps a column wide once its numbers reach three digits', () => {
    const limits: Record<string, number> = { bid: 99, tricks: 100 };
    show({ ...SPADES, inputs: SPADES.inputs.map((i) => ({ ...i, max: limits[i.id] ?? i.max })) });
    press('Start');
    expect(screen.getByText('Bid').parentElement).toHaveStyle({ gridTemplateColumns: 'minmax(0,1fr) 44px 80px' });
    expect(screen.getByRole('spinbutton', { name: 'Player 1 bid' })).toHaveClass('w-11');
    expect(screen.getByRole('spinbutton', { name: 'Player 1 tricks' })).toHaveClass('w-20');
  });
});
