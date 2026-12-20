import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { mountPad, startPad, showResults } from './helpers/startPad';
import PlayerScorePad, { ScoreSheet, type PadPlayer } from '../components/PlayerScorePad';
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

const reveal = vi.hoisted(() => vi.fn<(strip: HTMLElement, el: HTMLElement) => void>());
vi.mock('../client/revealInStrip', () => ({ revealInStrip: reveal }));
const fanfare = vi.hoisted(() => vi.fn<() => void>());
vi.mock('../client/tableSound', () => ({ playFanfare: fanfare }));

// The score pads' shared frame (components/PlayerScorePad.tsx), driven with a
// one-box pad of its own so the saved game, the setup, the score cards and the
// hand-on are held without a game's rules in the way.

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
      rules={{ lines: [{ text: 'Most points wins.' }], slug: 'azul' }}
    />
  );
}

const save = (game: unknown) => localStorage.setItem(KEY, JSON.stringify(game));
const player = (id: number, name: string, score = '') => ({ id, name, score });
const saved = () => JSON.parse(localStorage.getItem(KEY)!) as { players: Pl[]; active: number; started: boolean };
const card = (name: string) => screen.getByRole('button', { name: (label) => label.startsWith(`${name} `) });
const cardNames = () =>
  within(screen.getByRole('list', { name: 'Players' }))
    .getAllByRole('button')
    .map((b) => b.querySelector('span span')?.textContent);
const lit = () =>
  within(screen.getByRole('list', { name: 'Players' }))
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.querySelector('span span')?.textContent);
const nameBox = (n: number) => screen.getByLabelText(`Player ${n} name`) as HTMLInputElement;
const nameValues = () => screen.getAllByRole('textbox').map((b) => (b as HTMLInputElement).value);
const four = [player(1, 'A'), player(2, 'B'), player(3, 'C'), player(4, 'D')];

const FRESH = ['Player 1', 'Player 2'];

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('PlayerScorePad: the saved game', () => {
  it('loads a game saved in play and opens the saved player', () => {
    save({ players: [player(5, 'Ann', '3'), player(6, 'Bo'), player(7, 'Cy')], active: 1 });
    render(<Pad />);
    expect(cardNames()).toEqual(['Ann', 'Bo', 'Cy']);
    expect(lit()).toEqual(['Bo']);
  });

  it('loads a game saved at the setup there', () => {
    save({ players: [player(5, 'Ann'), player(6, 'Bo')], active: 0, started: false });
    render(<Pad />);
    expect(nameValues()).toEqual(['Ann', 'Bo']);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('accepts exactly the smallest and the largest table', () => {
    save({ players: [player(1, 'A'), player(2, 'B')], active: 0 });
    const small = render(<Pad />);
    expect(cardNames()).toEqual(['A', 'B']);
    small.unmount();
    save({ players: four, active: 3 });
    render(<Pad />);
    expect(cardNames()).toEqual(['A', 'B', 'C', 'D']);
    expect(lit()).toEqual(['D']);
  });

  it('accepts a player with id 0', () => {
    save({ players: [player(0, 'Zed'), player(1, 'B')], active: 0 });
    render(<Pad />);
    expect(cardNames()).toEqual(['Zed', 'B']);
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
  ])('starts fresh, at the setup, from a save with %s', (_what, game) => {
    save(game);
    render(<Pad />);
    expect(nameValues()).toEqual(FRESH);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('starts fresh from a save that is not JSON', () => {
    localStorage.setItem(KEY, '{"players":');
    render(<Pad />);
    expect(nameValues()).toEqual(FRESH);
  });

  it('takes a player that is not an object as no player when one is enough', () => {
    save({ players: [5], active: 0 });
    render(<Pad min={1} />);
    expect(nameValues()).toEqual(FRESH);
    save({ players: [null], active: 0 });
    const again = render(<Pad min={1} />);
    expect(within(again.container).getAllByRole('textbox')).toHaveLength(2);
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
    expect(cardNames()).toEqual(['A', 'B']);
    expect(lit()).toEqual(['A']);
  });

  it('numbers the players it adds after the highest saved id', () => {
    save({ players: [player(1000000, 'A'), player(1000001, 'B')], active: 0, started: false });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(saved().players.map((p) => p.id)).toEqual([1000000, 1000001, 1000002]);
  });

  it('keeps the game as it changes, and whether it has started', () => {
    render(<Pad />);
    expect(saved().started).toBe(false);
    startPad();
    expect(saved().started).toBe(true);
    fireEvent.change(screen.getByLabelText('Score'), { target: { value: '9' } });
    fireEvent.click(card('Player 2'));
    expect(saved().active).toBe(1);
    expect(saved().players.map((p) => p.score)).toEqual(['9', '']);
  });
});

describe('PlayerScorePad: the Scoring Rules card', () => {
  const rules = () => screen.queryByRole('region', { name: 'Scoring rules' });

  it('sits under Start, then under the player’s form, then under the Results', () => {
    render(<Pad />);
    expect(rules()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Scoring Rules' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(rules()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scoring Rules' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'See results' }));
    expect(screen.getByRole('region', { name: 'Results' })).toBeInTheDocument();
    expect(rules()).toBeInTheDocument();
  });
});

describe('PlayerScorePad: the setup', () => {
  it('asks for the names first, with no scores, cards or New game yet', () => {
    render(<Pad />);
    expect(nameValues()).toEqual(FRESH);
    expect(screen.queryByLabelText('Score')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Players' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New game' })).not.toBeInTheDocument();
  });

  it('adds a player named by their place, until the table is full', () => {
    render(<Pad max={3} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(nameValues()).toEqual([...FRESH, 'Player 3']);
    expect(screen.queryByRole('button', { name: 'Add player' })).not.toBeInTheDocument();
  });

  it('can add a player one short of the most', () => {
    save({ players: [player(1, 'A'), player(2, 'B'), player(3, 'C')], active: 0, started: false });
    render(<Pad max={4} />);
    expect(screen.getByRole('button', { name: 'Add player' })).toBeEnabled();
  });

  it('renames a player, and keeps the new name', () => {
    render(<Pad />);
    fireEvent.change(nameBox(2), { target: { value: 'Bo' } });
    expect(saved().players.map((p) => p.name)).toEqual(['Player 1', 'Bo']);
  });

  it('counts the players with the stepper, fewer only above the least', () => {
    render(<Pad />);
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    expect(removeButtons().at(-1)).toBeEnabled();
  });

  it('takes the last player away with Remove player', () => {
    save({ players: [player(1, 'A'), player(2, ''), player(3, 'C')], active: 0, started: false });
    render(<Pad />);
    removeLast();
    expect(nameValues()).toEqual(['A', '']);
  });

  it('Start opens the first player, and hides the names', () => {
    save({ players: four, active: 2, started: false });
    render(<Pad />);
    startPad();
    expect(lit()).toEqual(['A']);
    expect(screen.queryByRole('textbox', { name: /name$/ })).not.toBeInTheDocument();
  });

  it('draws what the pad sets up above the names, and above the cards', () => {
    render(<Pad setup={<h2>The table</h2>} />);
    expect(screen.getByRole('heading', { name: 'The table' })).toBeInTheDocument();
    startPad();
    expect(screen.getByRole('heading', { name: 'The table' })).toBeInTheDocument();
  });
});

describe('PlayerScorePad: the players in play', () => {
  it('opens a player from their card, and the results from the Results button', () => {
    mountPad(<Pad />);
    showResults();
    expect(screen.getByRole('region', { name: 'Results' })).toHaveTextContent('Player 1+Player 2');
    expect(screen.getByRole('region', { name: 'Results' })).toHaveAttribute('tabindex', '-1');
    expect(lit()).toEqual([]);
    fireEvent.click(card('Player 2'));
    expect(screen.queryByRole('region', { name: 'Results' })).not.toBeInTheDocument();
    expect(lit()).toEqual(['Player 2']);
  });

  it('names an unnamed player by their place, and shows each one running total', () => {
    save({ players: [player(1, 'A', '12'), { id: 2, name: ' ', score: '' }], active: 0 });
    render(<Pad />);
    expect(cardNames()).toEqual(['A', 'Player 2']);
    expect(card('A')).toHaveAccessibleName('A 12 pts');
    expect(card('Player 2')).toHaveAccessibleName('Player 2 0 pts');
  });

  it('colours the open card, and the others quietly', () => {
    mountPad(<Pad />);
    expect(card('Player 1')).toHaveClass('active', 'border-blue');
    expect(card('Player 2')).not.toHaveClass('active');
    expect(card('Player 2')).toHaveClass('border-border');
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

  it('opens the next player at the top of the form, then the results after the last', () => {
    mountPad(<Pad />);
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    expect(lit()).toEqual(['Player 2']);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(focus.mock.contexts[0]).toHaveAttribute('tabindex', '-1');

    fireEvent.click(screen.getByRole('button', { name: 'See results' }));
    const results = screen.getByRole('region', { name: 'Results' });
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(focus).toHaveBeenCalledTimes(2);
    expect(focus.mock.contexts[1]).toBe(results);
  });

  it('takes the phone on once, and leaves it alone when a card is tapped', () => {
    mountPad(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    fireEvent.click(card('Player 1'));
    fireEvent.click(card('Player 2'));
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

describe('PlayerScorePad: Clear', () => {
  it('names the player on screen, and is gone on the results', () => {
    mountPad(<Pad />);
    expect(screen.getByRole('button', { name: 'Clear Player 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next: Player 2' }));
    expect(screen.getByRole('button', { name: 'Clear Player 2' })).toBeInTheDocument();
    showResults();
    expect(screen.queryByRole('button', { name: /^Clear / })).not.toBeInTheDocument();
  });

  it("asks first, then empties only that player's scores and stays on them", () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    save({ players: [player(1, 'A', '3'), player(2, 'B', '5')], active: 1, started: true });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear B' }));
    expect(confirm).toHaveBeenCalledWith("Clear B's scores?");
    expect(saved().players.map((p) => p.score)).toEqual(['3', '']);
    expect(lit()).toEqual(['B']);
  });

  it('names a player with no name by their seat, and trims a name padded with spaces', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    save({ players: [player(1, '  A  ', '3'), player(2, '   ', '5'), player(3, '', '7')], active: 0, started: true });
    render(<Pad />);
    const clear = () => screen.getByRole('button', { name: /^Clear / });
    expect(clear().textContent).toBe('Clear A');
    fireEvent.click(clear());
    expect(confirm).toHaveBeenLastCalledWith("Clear A's scores?");
    fireEvent.click(card('Player 2'));
    expect(clear().textContent).toBe('Clear Player 2');
    fireEvent.click(clear());
    expect(confirm).toHaveBeenLastCalledWith("Clear Player 2's scores?");
    fireEvent.click(card('Player 3'));
    expect(clear().textContent).toBe('Clear Player 3');
    fireEvent.click(clear());
    expect(confirm).toHaveBeenLastCalledWith("Clear Player 3's scores?");
  });

  it('keeps every score when the question is refused', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    save({ players: [player(1, 'A', '3'), player(2, 'B', '5')], active: 1, started: true });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear B' }));
    expect(saved().players.map((p) => p.score)).toEqual(['3', '5']);
  });
});

describe('PlayerScorePad: a new game', () => {
  it('asks when anyone has scored, even only one player, and keeps the game if refused', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    save({ players: [player(1, 'A', '3'), player(2, 'B')], active: 1 });
    render(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
    expect(cardNames()).toEqual(['A', 'B']);
    expect(lit()).toEqual(['B']);
  });

  it('keeps the names, clears the scores and asks for the names again', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onNewGame = vi.fn();
    save({ players: [...four.slice(0, 3).map((p) => ({ ...p, score: '2' }))], active: 2 });
    render(<Pad onNewGame={onNewGame} />);
    showResults();
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(onNewGame).toHaveBeenCalledTimes(1);
    expect(nameValues()).toEqual(['A', 'B', 'C']);
    expect(saved().players.map((p) => p.score)).toEqual(['', '', '']);
    expect(saved().active).toBe(0);
    expect(saved().started).toBe(false);
    expect(screen.queryByRole('region', { name: 'Results' })).not.toBeInTheDocument();
    startPad();
    expect(lit()).toEqual(['A']);
  });

  it('starts without asking when nothing is scored, and works with no one to tell', () => {
    const confirm = vi.spyOn(window, 'confirm');
    mountPad(<Pad />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(nameValues()).toEqual(FRESH);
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
        scores={[1, 2]}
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
        scores={[1, 5, 5]}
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
      scores={[1, 2]}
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
