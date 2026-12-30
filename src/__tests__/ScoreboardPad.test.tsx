import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ScoreboardPad from '../components/ScoreboardPad';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { fakeLog, savedPlayers, withPadLog } from './helpers/padLog';

// ScoreboardPad (#517) for approved scoreboard cards, alone, so each card rule shows.

vi.mock('../components/ConfirmSheet', () => ({
  useConfirm: () => ({
    ask: (a: { title: string; run: () => void }) => {
      if (window.confirm(a.title)) a.run();
    },
    dialog: null,
  }),
}));

type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;
const BOARD: Board = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: 10,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  sources: [{ book: 1, page: 3, quote: 'q' }],
};
const LINES: RuleLine[] = [{ text: 'First to 10 wins.', page: 3 }];
const KEY = 'gameroom:score:card:azul';

const pad = (rules: Partial<Board> = {}, seats = { min: 2, max: 4 }, lines: RuleLine[] = LINES) => (
  <MemoryRouter>
    <ScoreboardPad slug="azul" rules={{ ...BOARD, ...rules }} seats={seats} ruleLines={() => lines} />
  </MemoryRouter>
);
const show = (...args: Parameters<typeof pad>) => render(pad(...args));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
const play = (...scores: string[]) => {
  scores.forEach((s, i) => type(`Player ${i + 1}`, s));
  press(/^Add round/);
};
const saved = () => JSON.parse(localStorage.getItem(KEY)!) as { names: string[]; rounds: number[][]; started: boolean };
const standings = () => within(screen.getByRole('list', { name: 'Standings' }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the players', () => {
  it('starts with the fewest players the game takes, named Player 1 on', () => {
    show({}, { min: 3, max: 4 });
    expect(screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value)).toEqual([
      'Player 1',
      'Player 2',
      'Player 3',
    ]);
  });

  it('adds a player up to the most, and takes the one that is pressed out, whichever it is', () => {
    show({}, { min: 2, max: 3 });
    press('Add player');
    expect(screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value)).toEqual([
      'Player 1',
      'Player 2',
      'Player 3',
    ]);
    expect(screen.queryByRole('button', { name: 'Add player' })).toBeNull();
    press('Remove Player 1');
    expect(screen.getAllByRole('textbox').map((t) => (t as HTMLInputElement).value)).toEqual(['Player 2', 'Player 3']);
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
  });

  it('gives the round a box for each player that is there once play starts', () => {
    show({}, { min: 2, max: 4 });
    press('Add player');
    press('Start');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(3);
    type('Player 1', '1');
    type('Player 2', '2');
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeDisabled();
    type('Player 3', '3');
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeEnabled();
  });

  it('keeps a box for each player after one is taken out', () => {
    show({}, { min: 2, max: 4 });
    press('Add player');
    press('Add player');
    press('Remove Player 3');
    press('Start');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(3);
    type('Player 1', '1');
    type('Player 2', '2');
    type('Player 4', '3');
    press(/^Add round/);
    expect(within(screen.getByRole('table')).getAllByRole('row').at(-1)).toHaveTextContent('Total123');
  });

  it('shows a blank or spaced name as Player and its place, and a name without its spaces', () => {
    show();
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 1 name' }), { target: { value: '   ' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 2 name' }), { target: { value: '  Zed ' } });
    press('Start');
    expect(standings().getByText('Player 1')).toBeInTheDocument();
    expect(standings().getByText('Zed')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Zed' })).toBeInTheDocument();
  });

  it('colours each name by its place, round again after the colours run out', () => {
    show({}, { min: 7, max: 7 });
    press('Start');
    const tone = (n: number) =>
      standings()
        .getByText(`Player ${n}`)
        .className.match(/text-team-text-\d/)![0];
    expect(tone(1)).toBe('text-team-text-1');
    expect(tone(6)).toBe('text-team-text-6');
    expect(tone(7)).toBe('text-team-text-1');
    const label = (n: number) => screen.getByText(`Player ${n}`, { selector: 'label' }).className;
    expect(label(7)).toContain('text-team-text-1');
    expect(label(2)).toContain('text-team-text-2');
  });
});

describe('the saved game', () => {
  it('is kept as the players, the rounds and whether play has started', () => {
    show();
    expect(saved()).toEqual({ names: ['Player 1', 'Player 2'], rounds: [], started: false });
    fireEvent.change(screen.getByRole('textbox', { name: 'Player 1 name' }), { target: { value: 'Ann' } });
    expect(saved().names).toEqual(['Ann', 'Player 2']);
    press('Start');
    expect(saved().started).toBe(true);
    type('Ann', '4');
    type('Player 2', '3');
    press(/^Add round/);
    expect(saved().rounds).toEqual([[4, 3]]);
  });

  it('comes back as it was left, play under way', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['Ann', 'Bo'], rounds: [[4, 3]], started: true }));
    show();
    expect(standings().getByText('Ann')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getAllByRole('row').at(-1)).toHaveTextContent('Total43');
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
  });

  it.each([
    ['text that is not JSON', '{nope'],
    ['a game of another shape', JSON.stringify({ names: 'Ann', rounds: [], started: true })],
    [
      'more players than the game seats',
      JSON.stringify({ names: ['A', 'B', 'C', 'D', 'E'], rounds: [], started: true }),
    ],
  ])('starts a fresh one over %s', (_name, text) => {
    localStorage.setItem(KEY, text);
    show();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });
});

describe('a round', () => {
  it('takes the box the player types in alone, up to 9999 and not below zero', () => {
    show();
    press('Start');
    type('Player 1', '12345');
    expect(screen.getByRole('spinbutton', { name: 'Player 1' })).toHaveValue(9999);
    expect(screen.getByRole('spinbutton', { name: 'Player 2' })).toHaveValue(null);
    type('Player 2', '-5');
    expect(screen.getByRole('spinbutton', { name: 'Player 2' })).toHaveValue(0);
  });

  it('takes a typed minus where the card allows it, up to −9999, with no sign button', () => {
    show({ negatives: true });
    press('Start');
    expect(screen.queryByRole('button', { name: /sign/ })).not.toBeInTheDocument();
    type('Player 1', '-5');
    expect(screen.getByRole('spinbutton', { name: 'Player 1' })).toHaveValue(-5);
    type('Player 2', '-12345');
    expect(screen.getByRole('spinbutton', { name: 'Player 2' })).toHaveValue(-9999);
  });

  it('keeps Add off, with no words, until every box is filled in, 0 included', () => {
    show();
    press('Start');
    expect(screen.queryByText(/Enter every player/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeDisabled();
    type('Player 1', '0');
    type('Player 2', '0');
    expect(screen.queryByText(/Enter every player/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add round 1' })).toBeEnabled();
  });

  it('is added, titled by its number, and cleared for the next', () => {
    show();
    press('Start');
    expect(screen.getByRole('heading', { name: 'Round 1' })).toBeInTheDocument();
    play('4', '3');
    expect(screen.getByRole('heading', { name: 'Round 2' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Player 1' })).toHaveValue(null);
    expect(screen.getByRole('button', { name: 'Add round 2' })).toBeDisabled();
    expect(standings().getByLabelText('Player 1: 4')).toBeInTheDocument();
  });

  it('shows no table before a round, and no sign of one being played', () => {
    show();
    press('Start');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('is taken back into the boxes, for as long as no round is being fixed', () => {
    show();
    press('Start');
    play('4', '3');
    press('Undo last round');
    expect(screen.getByRole('spinbutton', { name: 'Player 1' })).toHaveValue(4);
    expect(screen.queryByRole('table')).toBeNull();
    play('4', '3');
    press('Fix round 1');
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('is fixed in place, with Save, Cancel and Delete, and the title says so', () => {
    show();
    press('Start');
    play('4', '3');
    play('1', '1');
    press('Fix round 1');
    expect(screen.getByRole('heading', { name: 'Fix round 1' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Player 1' })).toHaveValue(4);
    type('Player 1', '6');
    press('Save');
    expect(within(screen.getByRole('table')).getAllByRole('row').at(-1)).toHaveTextContent('Total74');
    expect(screen.getByRole('heading', { name: 'Round 3' })).toBeInTheDocument();
    press('Fix round 2');
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    press('Cancel');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add round 3' })).toBeDisabled();
  });

  it('is deleted once confirmed', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    show();
    press('Start');
    play('4', '3');
    press('Fix round 1');
    press('Delete');
    expect(vi.spyOn(window, 'confirm')).toHaveBeenCalledWith('Delete round 1?');
    expect(screen.queryByRole('table')).toBeNull();
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('Round 1 deleted.');
  });

  it('moves the page to the form’s title and focuses it, as a round opens to fix, and not before', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    show();
    press('Start');
    play('4', '3');
    expect(scroll).not.toHaveBeenCalled();
    focus.mockClear();
    press('Fix round 1');
    const title = screen.getByRole('heading', { name: 'Fix round 1' });
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(focus.mock.instances).toContain(title);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    // @ts-expect-error jsdom has none, as the next test relies on
    delete Element.prototype.scrollIntoView;
  });

  it('opens a round to fix where the browser cannot scroll to a heading', () => {
    show();
    press('Start');
    play('4', '3');
    press('Fix round 1');
    expect(screen.getByRole('heading', { name: 'Fix round 1' })).toHaveFocus();
  });
});

describe('the end of a game', () => {
  it('says how many rounds are played of those the card sets, and nothing before one is played', () => {
    show({ target: null, rounds: 3 });
    press('Start');
    expect(screen.queryByRole('status')).toBeNull();
    play('1', '2');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 played.');
  });

  it('says nothing of rounds when the card sets none', () => {
    show();
    press('Start');
    play('1', '2');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('marks the leader only once the game is over, naming one winner with their total', () => {
    show();
    press('Start');
    play('4', '3');
    expect(document.querySelector('.sc-win')).toBeNull();
    play('7', '2');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 wins.11 pts');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(1);
    expect(document.querySelector('.sc-win')).toHaveTextContent('Player 1');
    expect(screen.queryByRole('button', { name: /^Add round/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Undo/ })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'New game' })).toBeInTheDocument();
    // The party is for a game just won.
    expect(document.querySelector('[aria-hidden="true"].pointer-events-none')).not.toBeNull();
  });

  it('names the leaders of a tie, under the card’s direction, with the lowest total winning on a low card', () => {
    show({ target: null, rounds: 1, direction: 'low' });
    press('Start');
    play('3', '3');
    expect(screen.getByRole('status')).toHaveTextContent('Player 1 and Player 2 tie for the win.3 pts');
    expect(document.querySelectorAll('.sc-win')).toHaveLength(2);
  });

  it('shows a game already over with no party, and the round form back while one is fixed', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['Ann', 'Bo'], rounds: [[11, 3]], started: true }));
    show();
    expect(screen.getByRole('status')).toHaveTextContent('Ann wins.11 pts');
    expect(document.querySelector('[aria-hidden="true"].pointer-events-none')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    press('Fix round 1');
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
    expect(screen.queryByText('Ann wins.')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('celebrates again when a fixed round brings a game back to its end', () => {
    localStorage.setItem(KEY, JSON.stringify({ names: ['Ann', 'Bo'], rounds: [[11, 3]], started: true }));
    show();
    press('Fix round 1');
    type('Ann', '12');
    press('Save');
    expect(screen.getByRole('status')).toHaveTextContent('Ann wins.12 pts');
    expect(document.querySelector('[aria-hidden="true"].pointer-events-none')).not.toBeNull();
  });

  it('starts over with the players kept, asking first, and with no question when nothing was played', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    show();
    press('Start');
    press('New game');
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    press('Start');
    play('4', '3');
    press('New game');
    expect(confirm).toHaveBeenCalledWith('Start a new game?');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(saved()).toEqual({ names: ['Player 1', 'Player 2'], rounds: [], started: false });
  });
});

describe('the Scoring Rules', () => {
  it('stay under the pad while a game is played, and are left out for a card with none', () => {
    const { unmount } = show();
    press('Start');
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    unmount();
    localStorage.clear();
    show({}, { min: 2, max: 4 }, []);
    press('Start');
    expect(screen.queryByRole('region', { name: 'Scoring rules' })).toBeNull();
  });

  it('are under the names before the start as well', () => {
    show();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });
});

describe('a target by player count and the hearts look (Love Letter)', () => {
  const LOVE = {
    target: null,
    targetByCount: [
      { players: 2, target: 6 },
      { players: 3, target: 5 },
    ],
    tokens: 'heart' as const,
  };
  const hearts = (name: string) => within(screen.getByRole('group', { name: (n) => n.startsWith(`${name} has`) }));

  it('starts with the count it is given', () => {
    render(
      <MemoryRouter>
        <ScoreboardPad slug="azul" rules={BOARD} seats={{ min: 2, max: 4 }} startCount={3} ruleLines={() => LINES} />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });

  it('keeps hearts, as many as the target for the players, and ends when one has them all', () => {
    show(LOVE, { min: 2, max: 3 });
    press('Start');
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 6 tokens' })).toBeInTheDocument();
    for (let n = 1; n <= 6; n++) press('Set Player 2 to ' + n + (n === 1 ? ' token' : ' tokens'));
    expect(screen.getByText('Player 2 wins.')).toBeInTheDocument();
    expect(hearts('Player 2').getAllByRole('button', { pressed: true })).toHaveLength(6);
    expect(saved().rounds).toHaveLength(6);
  });

  it('takes a heart back with Undo, and ends on the target for the new count', () => {
    show(LOVE, { min: 2, max: 3 });
    press('Add player');
    press('Start');
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 5 tokens' })).toBeInTheDocument();
    press('Set Player 1 to 2 tokens');
    press('Undo');
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 5 tokens' })).toBeInTheDocument();
  });

  it('takes hearts back one after another without asking about a form', () => {
    show(LOVE, { min: 2, max: 3 });
    press('Start');
    press('Set Player 1 to 1 token');
    press('Set Player 1 to 2 tokens');
    press('Undo');
    press('Undo');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 6 tokens' })).toBeInTheDocument();
  });

  it('takes the last filled heart off when it is tapped again', () => {
    show(LOVE, { min: 2, max: 3 });
    press('Start');
    press('Set Player 1 to 2 tokens');
    press('Set Player 1 to 2 tokens');
    expect(screen.getByRole('group', { name: 'Player 1 has 1 of 6 tokens' })).toBeInTheDocument();
  });
});

describe('hearts with nothing to draw them from', () => {
  it('falls back to rounds when the card has no target for these players', () => {
    show({ target: null, targetByCount: [{ players: 3, target: 5 }], tokens: 'heart' });
    press('Start');
    expect(screen.getByRole('button', { name: /^Add round/ })).toBeInTheDocument();
  });
});

describe('the play log (#627)', () => {
  it('saves the result as its win shows, each player with their total, and a new play after New game', () => {
    const log = fakeLog();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(withPadLog(pad(), log));
    press('Start');
    play('4', '3');
    expect(log.log).not.toHaveBeenCalled();
    play('7', '2');
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 11, won: true },
        { name: 'Player 2', score: 5, won: false },
      ],
    ]);
    press('New game');
    press('Start');
    play('10', '0');
    expect(log.log).toHaveBeenCalledTimes(2);
    expect(log.log.mock.calls[1][0].id).not.toBe(log.log.mock.calls[0][0].id);
  });

  it('marks those who reach the hearts on a hearts card', () => {
    const log = fakeLog();
    render(withPadLog(pad({ tokens: 'heart', target: 3 }), log));
    press('Start');
    press('Set Player 1 to 3 tokens');
    expect(savedPlayers(log)).toEqual([
      [
        { name: 'Player 1', score: 3, won: true },
        { name: 'Player 2', score: 0, won: false },
      ],
    ]);
  });
});
