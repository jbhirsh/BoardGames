import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PlayerScorePad, { ScoreSheet, type PadPlayer } from '../components/PlayerScorePad';

// The score pads' shared frame (components/PlayerScorePad.tsx), driven with a
// one-box pad of its own so the saved game, the player strip and the hand-on
// are held without a game's rules in the way.

const reveal = vi.hoisted(() => vi.fn<(strip: HTMLElement, el: HTMLElement) => void>());
vi.mock('../client/revealInStrip', () => ({ revealInStrip: reveal }));
const fanfare = vi.hoisted(() => vi.fn<() => void>());
vi.mock('../client/tableSound', () => ({ playFanfare: fanfare }));

interface Pl extends PadPlayer {
  score: string;
}

const KEY = 'pad-test';

function Pad({
  min = 2,
  max = 4,
  onNewGame,
  setup,
}: {
  min?: number;
  max?: number;
  onNewGame?: () => void;
  setup?: React.ReactNode;
}) {
  return (
    <PlayerScorePad<Pl>
      storageKey={KEY}
      minPlayers={min}
      maxPlayers={max}
      blank={() => ({ score: '' })}
      valid={(r) => typeof r.score === 'string'}
      hasScores={(p) => p.score !== ''}
      form={(p, update) => (
        <input aria-label="Score" value={p.score} onChange={(e) => update({ score: e.target.value })} />
      )}
      total={(p) => Number(p.score || 0)}
      unit="pts"
      results={(players) => <p>{players.map((p) => p.name).join('+')}</p>}
      onNewGame={onNewGame}
      setup={setup}
    />
  );
}

const save = (game: unknown) => localStorage.setItem(KEY, JSON.stringify(game));
const player = (id: number, name: string, score = '') => ({ id, name, score });
const saved = () => JSON.parse(localStorage.getItem(KEY)!) as { players: Pl[]; active: number };
const tab = (name: string) => screen.getByRole('button', { name });
const tabNames = () =>
  screen
    .getAllByRole('button', { name: /^(?!Remove|Add player|Results|New game|Next|See results)/ })
    .map((b) => b.textContent);
const lit = () => screen.getAllByRole('button').filter((b) => b.classList.contains('active'));
const nameBox = () => screen.getByLabelText('Player Name') as HTMLInputElement;
const four = [player(1, 'A'), player(2, 'B'), player(3, 'C'), player(4, 'D')];

const FRESH = ['Player 1', 'Player 2'];
const freshNames = () => expect(tabNames()).toEqual(FRESH);

beforeEach(() => {
  localStorage.clear();
  reveal.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('PlayerScorePad: the saved game', () => {
  it('loads a saved game and opens the saved player', () => {
    save({ players: [player(5, 'Ann', '3'), player(6, 'Bo'), player(7, 'Cy')], active: 1 });
    render(<Pad />);
    expect(tabNames()).toEqual(['Ann', 'Bo', 'Cy']);
    expect(nameBox()).toHaveValue('Bo');
    expect(lit().map((b) => b.textContent)).toEqual(['Bo']);
  });

  it('accepts exactly the smallest and the largest table', () => {
    save({ players: [player(1, 'A'), player(2, 'B')], active: 0 });
    const small = render(<Pad />);
    expect(tabNames()).toEqual(['A', 'B']);
    small.unmount();
    save({ players: four, active: 3 });
    render(<Pad />);
    expect(tabNames()).toEqual(['A', 'B', 'C', 'D']);
    expect(lit().map((b) => b.textContent)).toEqual(['D']);
  });

  it('accepts a player with id 0', () => {
    save({ players: [player(0, 'Zed'), player(1, 'B')], active: 0 });
    render(<Pad />);
    expect(tabNames()).toEqual(['Zed', 'B']);
  });

  it.each([
    ['one player fewer than the least', { players: [player(1, 'A')], active: 0 }],
    ['one player more than the most', { players: [...four, player(5, 'E')], active: 0 }],
    ['no list of players', { players: 'AB', active: 0 }],
    ['an object for the players', { players: { length: 2, 0: player(1, 'A'), 1: player(2, 'B') }, active: 0 }],
    ['a player that is a number', { players: [player(1, 'A'), 7], active: 0 }],
    ['a player that is null', { players: [player(1, 'A'), null], active: 0 }],
    ['a player with a fractional id', { players: [player(1, 'A'), player(1.5, 'B')], active: 0 }],
    ['a player with a negative id', { players: [player(1, 'A'), player(-1, 'B')], active: 0 }],
    ['a player with an id that is text', { players: [player(1, 'A'), { id: '2', name: 'B', score: '' }], active: 0 }],
    ['a player with no id', { players: [player(1, 'A'), { name: 'B', score: '' }], active: 0 }],
    ['a player whose name is a number', { players: [player(1, 'A'), { id: 2, name: 7, score: '' }], active: 0 }],
    ['a player the pad would not write', { players: [player(1, 'A'), { id: 2, name: 'B', score: 4 }], active: 0 }],
    ['two players with one id', { players: [player(1, 'A'), player(1, 'B')], active: 0 }],
    [
      'one good player and one bad one among three',
      { players: [player(1, 'A'), player(2, 'B'), { id: 3 }], active: 0 },
    ],
    ['a list that is not a game', [player(1, 'A'), player(2, 'B')]],
    ['a number', 7],
    ['a text', 'players'],
    ['nothing', null],
  ])('starts fresh from a save with %s', (_what, game) => {
    save(game);
    render(<Pad />);
    freshNames();
    expect(nameBox()).toHaveValue('Player 1');
  });

  it('starts fresh from a save that is not JSON', () => {
    localStorage.setItem(KEY, '{"players":');
    render(<Pad />);
    freshNames();
  });

  it('takes a player that is not an object as no player when one is enough', () => {
    save({ players: [5], active: 0 });
    render(<Pad min={1} />);
    freshNames();
    save({ players: [null], active: 0 });
    const again = render(<Pad min={1} />);
    expect(within(again.container).getAllByRole('button', { name: /^Player/ })).toHaveLength(2);
  });

  it.each([
    ['a negative place', -1],
    ['a place past the last player', 2],
    ['a place that is text', '1'],
    ['no place', undefined],
    ['a place that is null', null],
    ['a place with a fraction', 0.5],
  ])('opens the first player for %s', (_what, active) => {
    save({ players: [player(1, 'A'), player(2, 'B')], active });
    render(<Pad />);
    expect(tabNames()).toEqual(['A', 'B']);
    expect(lit().map((b) => b.textContent)).toEqual(['A']);
    expect(nameBox()).toHaveValue('A');
  });

  it('numbers the players it adds after the highest saved id', () => {
    save({ players: [player(1000000, 'A'), player(1000001, 'B')], active: 0 });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(saved().players.map((p) => p.id)).toEqual([1000000, 1000001, 1000002]);
  });

  it('keeps the game as it changes', () => {
    render(<Pad />);
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '9' } });
    fireEvent.click(tab('Player 2'));
    expect(saved().active).toBe(1);
    expect(saved().players.map((p) => p.score)).toEqual(['9', '']);
  });
});

describe('PlayerScorePad: the players', () => {
  it('adds a player named by their place and opens them, until the table is full', () => {
    render(<Pad max={3} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(tabNames()).toEqual([...FRESH, 'Player 3']);
    expect(lit().map((b) => b.textContent)).toEqual(['Player 3']);
    expect(nameBox()).toHaveValue('Player 3');
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
  });

  it('shows Add player one short of the most', () => {
    save({ players: [player(1, 'A'), player(2, 'B'), player(3, 'C')], active: 0 });
    render(<Pad max={4} />);
    expect(screen.getByRole('button', { name: 'Add player' })).toBeInTheDocument();
  });

  it('renames the open player only', () => {
    render(<Pad />);
    fireEvent.click(tab('Player 2'));
    fireEvent.change(nameBox(), { target: { value: 'Bo' } });
    expect(tabNames()).toEqual(['Player 1', 'Bo']);
    expect(saved().players.map((p) => p.name)).toEqual(['Player 1', 'Bo']);
  });

  it('puts the remove buttons on every tab once there are more than the least, and not before', () => {
    render(<Pad />);
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(screen.getAllByRole('button', { name: /^Remove/ })).toHaveLength(3);
  });

  it('shows the remove button of the open tab on a phone and hides the others', () => {
    save({ players: four, active: 1 });
    render(<Pad />);
    expect(screen.getByRole('button', { name: 'Remove B' })).not.toHaveClass('max-sm:hidden');
    expect(screen.getByRole('button', { name: 'Remove A' })).toHaveClass('max-sm:hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByRole('button', { name: 'Remove B' })).toHaveClass('max-sm:hidden');
  });

  it.each([
    ['one before the open player, which keeps the open player', 2, 0, ['B', 'C', 'D'], 'C'],
    ['the open player, which opens the one before', 2, 2, ['A', 'B', 'D'], 'B'],
    ['the first player while open, which opens the next', 0, 0, ['B', 'C', 'D'], 'B'],
    ['one after the open player, which leaves it open', 1, 3, ['A', 'B', 'C'], 'B'],
    ['the first player while another is open', 3, 0, ['B', 'C', 'D'], 'D'],
  ])('removing %s', (_what, active, removed, left, open) => {
    save({ players: four, active });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: `Remove ${'ABCD'[removed]}` }));
    expect(tabNames()).toEqual(left);
    expect(lit().map((b) => b.textContent)).toEqual([open]);
    expect(nameBox()).toHaveValue(open);
  });

  it('removes a player without scores without asking', () => {
    const confirm = vi.spyOn(window, 'confirm');
    save({ players: four, active: 0 });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove C' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(tabNames()).toEqual(['A', 'B', 'D']);
  });

  it('asks before removing a player with scores, by name, and keeps them if refused', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    save({ players: [player(1, 'A'), player(2, 'B', '5'), player(3, 'C')], active: 0 });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove B' }));
    expect(confirm).toHaveBeenCalledWith('Remove B and their scores?');
    expect(tabNames()).toEqual(['A', 'B', 'C']);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove B' }));
    expect(tabNames()).toEqual(['A', 'C']);
  });

  it('opens a player from their tab, and the results from theirs', () => {
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByRole('region', { name: 'Results' })).toHaveTextContent('Player 1+Player 2');
    expect(screen.getByRole('region', { name: 'Results' })).toHaveAttribute('tabindex', '-1');
    expect(lit().map((b) => b.textContent)).toEqual(['Results']);
    fireEvent.click(tab('Player 2'));
    expect(screen.queryByRole('region', { name: 'Results' })).not.toBeInTheDocument();
    expect(lit().map((b) => b.textContent)).toEqual(['Player 2']);
    expect(nameBox()).toHaveValue('Player 2');
  });
});

describe('PlayerScorePad: the strip', () => {
  it('scrolls the strip to the open tab only', () => {
    render(<Pad />);
    const frame = (name: string) => tab(name).parentElement!;
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenLastCalledWith(frame('Player 1').parentElement, frame('Player 1'));
    fireEvent.click(tab('Player 2'));
    expect(reveal).toHaveBeenLastCalledWith(frame('Player 2').parentElement, frame('Player 2'));
    expect(reveal.mock.calls.every(([, el]) => el === frame('Player 1') || el === frame('Player 2'))).toBe(true);
  });

  it('lets go of a tab that leaves without scrolling', () => {
    const { unmount } = render(<Pad />);
    reveal.mockClear();
    expect(() => unmount()).not.toThrow();
    expect(reveal).not.toHaveBeenCalled();
  });

  it('colours the open tab and its frame, and the others quietly', () => {
    render(<Pad />);
    expect(tab('Player 1')).toHaveClass('active', 'text-blue');
    expect(tab('Player 1').parentElement).toHaveClass('border-blue-tint/30', 'bg-blue-bg');
    expect(tab('Player 2')).toHaveClass('text-text3');
    expect(tab('Player 2')).not.toHaveClass('active');
    expect(tab('Player 2').parentElement).toHaveClass('border-border', 'bg-bg2');
    expect(tab('Player 2').parentElement).not.toHaveClass('bg-blue-bg');
  });
});

describe('PlayerScorePad: handing the phone on', () => {
  let scroll: Mock<Element['scrollIntoView']>;
  let focus: Mock<HTMLElement['focus']>;
  beforeEach(() => {
    scroll = vi.fn<Element['scrollIntoView']>();
    Element.prototype.scrollIntoView = scroll;
    focus = vi.spyOn(HTMLElement.prototype, 'focus');
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('opens the next player at their name, then the results after the last', () => {
    render(<Pad />);
    expect(scroll).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    expect(nameBox()).toHaveValue('Player 2');
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(focus.mock.contexts[0]).toBe(nameBox());

    fireEvent.click(screen.getByRole('button', { name: 'See results' }));
    const results = screen.getByRole('region', { name: 'Results' });
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(focus).toHaveBeenCalledTimes(2);
    expect(focus.mock.contexts[1]).toBe(results);
  });

  it('takes the phone on once, and leaves it alone when a tab is tapped', () => {
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    fireEvent.click(tab('Player 1'));
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    fireEvent.click(tab('Player 2'));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('names the next player, or plainly when unnamed, and the total and unit of the open one', () => {
    save({ players: [player(1, 'A', '12'), { id: 2, name: '', score: '' }], active: 0 });
    render(<Pad />);
    expect(screen.getByRole('button', { name: /Next: next player/ })).toBeInTheDocument();
    expect(screen.getByText('12 pts')).toBeInTheDocument();
  });
});

describe('PlayerScorePad: a new game', () => {
  it('asks when anyone has scored, even only one player, and keeps the game if refused', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    save({ players: [player(1, 'A', '3'), player(2, 'B')], active: 1 });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(confirm).toHaveBeenCalledWith('Clear every score and start a new game?');
    expect(tabNames()).toEqual(['A', 'B']);
    expect(nameBox()).toHaveValue('B');
  });

  it('starts over with two fresh players, the first open and the table not on the results', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onNewGame = vi.fn();
    save({ players: [...four.slice(0, 3).map((p) => ({ ...p, score: '2' }))], active: 2 });
    render(<Pad onNewGame={onNewGame} />);
    fireEvent.click(screen.getByRole('button', { name: 'Results' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(onNewGame).toHaveBeenCalledTimes(1);
    freshNames();
    expect(saved().players.map((p) => p.score)).toEqual(['', '']);
    expect(saved().active).toBe(0);
    expect(screen.queryByRole('region', { name: 'Results' })).not.toBeInTheDocument();
    expect(lit().map((b) => b.textContent)).toEqual(['Player 1']);
  });

  it('starts without asking when nothing is scored, and works with no one to tell', () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(confirm).not.toHaveBeenCalled();
    freshNames();
  });

  it('draws what the pad sets up above the players', () => {
    render(<Pad setup={<h2>The table</h2>} />);
    expect(screen.getByRole('heading', { name: 'The table' })).toBeInTheDocument();
  });
});

describe('ScoreSheet', () => {
  it('crowns the winners and shades their column', () => {
    render(
      <ScoreSheet
        players={[
          { id: 1, name: 'A' },
          { id: 2, name: 'B' },
        ]}
        rows={[{ key: 'r', label: 'Row', cells: ['1', '2'] }]}
        totals={['1', '2']}
        places={['2nd', '1st']}
        won={[false, true]}
        unit="points"
      />,
    );
    const heads = screen.getAllByRole('columnheader').slice(1);
    expect(heads.map((h) => h.querySelector('svg') !== null)).toEqual([false, true]);
    expect(heads[1].querySelector('svg')).toHaveClass('mx-auto', 'mb-0.5', 'size-7', 'text-crown');
    expect(heads[0].className).not.toBe(heads[1].className);
    const cells = screen.getAllByRole('cell');
    expect(cells.map((c) => c.textContent)).toEqual(['1', '2', '1', '2', '2nd', '1st']);
    expect(cells[0].className).not.toBe(cells[1].className);
    expect(cells[2].className).not.toBe(cells[3].className);
    expect(cells[4].className).not.toBe(cells[5].className);
  });

  it('names a winner with no name by their seat, and says "win" for a tie', () => {
    render(
      <ScoreSheet
        players={[
          { id: 1, name: 'A' },
          { id: 2, name: ' ' },
          { id: 3, name: 'C' },
        ]}
        rows={[{ key: 'r', label: 'Row', cells: ['1', '5', '5'] }]}
        totals={['1', '5', '5']}
        places={['3rd', '1st', '1st']}
        won={[false, true, true]}
        unit="points"
      />,
    );
    expect(screen.getByText('Player 2 and C win.')).toBeInTheDocument();
  });

  const sheet = (won: boolean[]) => (
    <ScoreSheet
      players={[
        { id: 1, name: 'A' },
        { id: 2, name: 'B' },
      ]}
      rows={[{ key: 'r', label: 'Row', cells: ['1', '2'] }]}
      totals={['1', '2']}
      places={['2nd', '1st']}
      won={won}
      unit="points"
    />
  );

  it('says "wins" for one winner, with their total, and plays the fanfare once', () => {
    fanfare.mockClear();
    render(sheet([false, true]));
    expect(screen.getByText('B wins.')).toBeInTheDocument();
    expect(screen.getByText('2 points')).toBeInTheDocument();
    expect(fanfare).toHaveBeenCalledTimes(1);
  });

  it('crowns a winner in the first seat', () => {
    fanfare.mockClear();
    render(sheet([true, false]));
    expect(screen.getByText('A wins.')).toBeInTheDocument();
    expect(fanfare).toHaveBeenCalledTimes(1);
  });

  it('shows no banner and plays no fanfare when nobody has won', () => {
    fanfare.mockClear();
    render(sheet([false, false]));
    expect(screen.queryByText(/wins?\.$/)).not.toBeInTheDocument();
    expect(fanfare).not.toHaveBeenCalled();
  });
});
