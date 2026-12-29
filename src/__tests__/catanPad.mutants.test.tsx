import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CatanPlayers from '../components/CatanPlayers';
import CatanTray from '../components/CatanTray';
import DiceLog from '../components/DiceLog';
import LivePad from '../components/LivePad';
import { CATAN, CATAN_CITIES_AND_KNIGHTS } from '../data/pads';
import { newGame, toggle, type LiveGame } from '../utils/livePad';
import { press as pressIn } from './helpers/buttons';
import { fakeLog, savedPlayers, withPadLog } from './helpers/padLog';

// What Catan's pad draws for each state: the rows, the tray, the dice log and the screen's resets.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

// A short Undo history, so filling it takes a few presses rather than a hundred renders of the pad.
// The app's own number is checked beside it.
vi.mock('../utils/livePad', async (original) => ({
  ...(await original<typeof import('../utils/livePad')>()),
  PAST_MOST: 4,
}));

const NAMES = ['Ana', 'Ben', 'Cy'];
const press = (name: string | RegExp) => pressIn(document, name);
const classes = (el: Element) => el.getAttribute('class')!.split(' ');
/** A game where each player holds this many victory cards, over their two settlements. */
const cards = (...held: number[]): LiveGame => ({
  hands: held.map((n) => ({ settlements: 2, cities: 0, cards: n })),
  held: {},
});

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Catan's player rows", () => {
  const rows = (game: LiveGame, chosen = 1) => {
    render(
      <CatanPlayers spec={CATAN} game={game} names={NAMES} colors={[0, 1, 2]} chosen={chosen} onChoose={() => {}} />,
    );
    return within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button');
  };

  it('marks the chosen row alone', () => {
    const shown = rows(cards(0, 0, 0));
    expect(shown.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(shown.map((b) => classes(b).includes('active'))).toEqual([false, true, false]);
  });

  it('says how far a player has to go only within two of the target', () => {
    const texts = (game: LiveGame) => rows(game).map((b) => /\d to go/.exec(b.textContent!)?.[0] ?? '');
    expect(texts(cards(5, 6, 7))).toEqual(['', '2 to go', '1 to go']);
    cleanup();
    expect(texts(cards(8, 9, 0))).toEqual(['', '', '']);
  });

  it('draws a hex for each point of the target, filled for each point had', () => {
    const [first] = rows(cards(1, 0, 0));
    const hexes = [...first.querySelectorAll('polygon')];
    expect(hexes).toHaveLength(10);
    expect(hexes.map((h) => classes(h).includes('fill-(--pc-mark)'))).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(classes(hexes[9])).toContain('stroke-border2');
  });
});

describe("Catan's tray", () => {
  const onChange = vi.fn<(next: LiveGame, did: string) => void>();
  const tray = (game: LiveGame, spec = CATAN, player = 0) =>
    render(
      <CatanTray
        spec={spec}
        game={game}
        names={NAMES}
        colors={[0, 1, 2]}
        player={player}
        onChange={onChange}
        undo={null}
      />,
    );
  const add = (one: string) => screen.getByRole('button', { name: (label) => label.endsWith(`Add a ${one} for Ana`) });

  it('draws each piece’s model, with a plus only where one can be had', () => {
    tray(cards(5, 0, 0));
    for (const [one, open] of [
      ['settlement', true],
      ['city', true],
      ['card', false],
    ] as const) {
      const [model, plus] = add(one).querySelectorAll('svg');
      const drawn = [...model.querySelectorAll('path')].map((p) => p.getAttribute('d'));
      expect(drawn.every(Boolean)).toBe(true);
      expect(classes(model).includes('opacity-45')).toBe(!open);
      expect(plus?.querySelector('path')?.getAttribute('d')).toBe(open ? 'M8 2v12M2 8h12' : undefined);
    }
  });

  it('has a model for every Cities & Knights piece', () => {
    tray(newGame(CATAN_CITIES_AND_KNIGHTS, 3), CATAN_CITIES_AND_KNIGHTS);
    for (const piece of CATAN_CITIES_AND_KNIGHTS.pieces) {
      const paths = [...add(piece.one).querySelector('svg')!.querySelectorAll('path')];
      expect(paths.map((p) => Boolean(p.getAttribute('d')))).toEqual([true, true, true]);
    }
  });

  it('says whether an award was claimed, taken or lost', () => {
    onChange.mockClear();
    const road = CATAN.awards[0];
    tray(newGame(CATAN, 3));
    press(/^Longest Road/);
    cleanup();
    tray(toggle(newGame(CATAN, 3), 1, road));
    press(/^Longest Road/);
    cleanup();
    tray(toggle(newGame(CATAN, 3), 0, road));
    press(/^Longest Road/);
    expect(onChange.mock.calls.map(([, did]) => did)).toEqual([
      'Ana claimed Longest Road',
      'Ana took Longest Road from Ben',
      'Ana lost Longest Road',
    ]);
  });
});

describe("Catan's dice log", () => {
  const onRolls = vi.fn<(rolls: number[]) => void>();
  const log = (rolls: number[]) => render(<DiceLog rolls={rolls} onRolls={onRolls} />);
  const token = (n: number) => screen.getByRole('button', { name: `Rolled ${n}` });
  const chart = () => screen.getByRole('img', { name: /Rolls so far/ });
  /** Each number's bar height and odds mark, as percentages. */
  const bars = () =>
    [...chart().children].map((column) => {
      const [bar, mark] = column.querySelectorAll<HTMLElement>('span');
      return [parseFloat(bar.style.height), parseFloat(mark.style.bottom)];
    });
  const ROLLS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  it('lays each number’s token on its land, red for six and eight, with a dot for each way', () => {
    log([]);
    const land = (n: number) => classes(token(n).querySelector('[data-land]')!)[2];
    expect(ROLLS.map(land)).toEqual(
      [
        'forest',
        'fields',
        'pasture',
        'hills',
        'mountains',
        'desert',
        'forest',
        'pasture',
        'hills',
        'mountains',
        'fields',
      ].map((t) => `bg-catan-${t}`),
    );
    const hot = ROLLS.filter((n) => token(n).querySelector('.text-catan-token-hot'));
    expect(hot).toEqual([6, 8]);
    expect(ROLLS.map((n) => token(n).querySelectorAll('.bg-current').length)).toEqual([
      1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1,
    ]);
    expect(new Set(ROLLS.map((n) => token(n).parentElement!)).size).toBe(3);
  });

  it('bolds six and eight under the chart', () => {
    log([]);
    const labels = [...chart().children].map((c) => c.lastElementChild!);
    expect(labels.map((l) => l.textContent)).toEqual(ROLLS.map(String));
    expect(labels.filter((l) => classes(l).includes('text-error-fg')).map((l) => l.textContent)).toEqual(['6', '8']);
  });

  it('scales the bars to the most rolled, three at the least', () => {
    log([]);
    expect(bars()).toEqual(ROLLS.map(() => [0, 0]));
    cleanup();
    log([7, 7, 7, 7]);
    expect(bars()[5][0]).toBe(100);
    expect(bars()[5][1]).toBeCloseTo(16.667, 2);
  });

  it('scales to what the odds expect where that is higher', () => {
    log([...ROLLS, ...ROLLS, ...ROLLS]);
    expect(bars()[5][1]).toBe(100);
    expect(bars()[5][0]).toBeCloseTo(54.545, 2);
  });

  it('shows the last six rolls, newest first', () => {
    log([2, 3, 4, 5, 6, 8, 9, 10]);
    const strip = screen.getByText('Last').parentElement!;
    const chips = [...strip.querySelectorAll('span')].slice(1);
    expect(chips.map((c) => c.textContent)).toEqual(['10', '9', '8', '6', '5', '4']);
    expect(chips.map((c) => classes(c).includes('bg-blue-fill'))).toEqual([true, false, false, false, false, false]);
  });

  it('counts the rolls, and takes the last one back', () => {
    log([]);
    expect(screen.getByText('0 rolls')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo last roll' })).toBeDisabled();
    cleanup();
    log([4]);
    expect(screen.getByText('1 roll')).toBeInTheDocument();
    cleanup();
    onRolls.mockClear();
    log([4, 5, 9]);
    press('Undo last roll');
    press('Rolled 3');
    expect(onRolls.mock.calls).toEqual([[[4, 5]], [[4, 5, 9, 3]]]);
  });
});

describe("Catan's screen", () => {
  const show = (log = fakeLog()) =>
    render(
      <MemoryRouter>
        {withPadLog(<LivePad spec={CATAN} storageKey="catan" startCount={3} ruleLines={() => []} slug="catan" />, log, {
          gameId: 'catan',
          part: '',
          logs: true,
        })}
      </MemoryRouter>,
    );
  const start = () => press('Start');
  const players = () => within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button');
  const win = () => {
    press(/^Longest Road/);
    press(/^Largest Army/);
    for (let i = 0; i < 4; i++) press(/Add a card for/);
  };
  const again = () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    press('New game');
    start();
  };

  it('calls a player with no name by their seat', () => {
    show();
    fireEvent.change(screen.getAllByRole('textbox')[1], { target: { value: '   ' } });
    fireEvent.change(screen.getAllByRole('textbox')[2], { target: { value: ' Cy ' } });
    start();
    expect(players().map((b) => b.getAttribute('aria-pressed') && b.textContent)).toEqual([
      'PPlayer 12',
      'PPlayer 22',
      'CCy2',
    ]);
  });

  it('takes back one step at a time, a hundred at most', async () => {
    const { PAST_MOST } = await vi.importActual<typeof import('../utils/livePad')>('../utils/livePad');
    expect(PAST_MOST).toBe(100);
    show();
    start();
    press(/Add a city for/);
    press(/Add a settlement for/);
    press(/^Undo:/);
    press(/^Undo:/);
    expect(players()[0]).toHaveTextContent('2');
    for (let i = 0; i < 5; i++) press(/^Longest Road/);
    for (let i = 0; i < 4; i++) press(/^Undo:/);
    expect(screen.getByRole('button', { name: 'Nothing to undo yet' })).toBeDisabled();
  });

  it('starts over with nothing left of the last game', () => {
    show();
    start();
    fireEvent.click(players()[2]);
    press(/Add a city for/);
    fireEvent.click(screen.getByRole('radio', { name: 'Dice log' }));
    press('Rolled 8');
    again();
    expect(screen.getByRole('radio', { name: 'Points' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Nothing to undo yet' })).toBeDisabled();
    expect(players().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    fireEvent.click(screen.getByRole('radio', { name: 'Dice log' }));
    expect(screen.getByText('0 rolls')).toBeInTheDocument();
  });

  it('logs each game it finishes, with who won', () => {
    const log = fakeLog();
    show(log);
    start();
    fireEvent.click(players()[1]);
    win();
    expect(screen.getByRole('button', { name: 'Undo that point' })).toBeEnabled();
    again();
    win();
    const saved = savedPlayers(log);
    expect(saved).toHaveLength(2);
    expect(saved[0]).toEqual([
      { name: 'Player 1', score: 2, won: false },
      { name: 'Player 2', score: 10, won: true },
      { name: 'Player 3', score: 2, won: false },
    ]);
    expect(log.log.mock.calls[0]![0].id).not.toBe(log.log.mock.calls[1]![0].id);
  });

  it('lists the standings from the most points, and celebrates a win just made', () => {
    show();
    start();
    fireEvent.click(players()[2]);
    press(/Add a city for/);
    fireEvent.click(players()[1]);
    press(/^Longest Road/);
    press(/^Largest Army/);
    fireEvent.click(screen.getByRole('radio', { name: 'Dice log' }));
    press('Rolled 8');
    press('Rolled 8');
    fireEvent.click(screen.getByRole('radio', { name: 'Points' }));
    for (let i = 0; i < 4; i++) press(/Add a card for/);
    const standings = within(screen.getByRole('list', { name: 'Standings' })).getAllByRole('listitem');
    expect(standings.map((li) => li.textContent!.replace(/^\w/, '').slice(0, 8))).toEqual([
      'Player 2',
      'Player 3',
      'Player 1',
    ]);
    expect(screen.getByText('Number of the night: 8').parentElement).toHaveTextContent('Rolled 2 times out of 2');
    expect(document.querySelector('.animate-confetti, [class*="confetti"]')).not.toBeNull();
    cleanup();
    show();
    expect(screen.getByRole('list', { name: 'Standings' })).toBeInTheDocument();
    expect(document.querySelector('.animate-confetti, [class*="confetti"]')).toBeNull();
  });
});

describe("Catan's seats", () => {
  it('gives an added player a hand and a colour of their own', () => {
    render(
      <MemoryRouter>
        <LivePad spec={CATAN} storageKey="seats" startCount={3} ruleLines={() => []} slug="catan" />
      </MemoryRouter>,
    );
    expect(screen.getByText('First to 10 points')).toBeInTheDocument();
    press(/Add player/i);
    expect(screen.getByRole('button', { name: /Player 4\s*White/ })).toBeInTheDocument();
    press('Start');
    const players = within(screen.getByRole('list', { name: 'Players' })).getAllByRole('button');
    expect(players.map((b) => b.textContent)).toEqual(['PPlayer 12', 'PPlayer 22', 'PPlayer 32', 'PPlayer 42']);
  });
});
