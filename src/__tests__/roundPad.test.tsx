import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import CalculatorPreview from '../components/CalculatorPreview';
import ScoreboardPad from '../components/ScoreboardPad';
import TeamPad from '../components/TeamPad';
import type { PlayableCalculator } from '../data/gameCards';
import { cardKeyOf, specFromScoreboard } from '../data/sheetPads';
import type { TeamGameRules } from '../data/scoreCalculators';
import { namedIn, pickScores, readBoardSave } from '../utils/generatedPads';

// The round pad's picked rounds (who won, who went out) and its End game, for games with no end score.

type Board = Extract<PlayableCalculator, { type: 'scoreboard' }>;
const OPEN: Board = {
  type: 'scoreboard',
  targetByCount: null,
  tokens: null,
  target: null,
  rounds: null,
  direction: 'high',
  start: 0,
  negatives: false,
  sources: [{ book: 1, page: 3, quote: 'q' }],
};

const pad = (key: string, rules: Partial<Board> = {}, players = 3) => (
  <MemoryRouter>
    <ScoreboardPad
      slug={key}
      rules={specFromScoreboard({ ...OPEN, ...rules }, key)}
      seats={{ min: players, max: 8 }}
      ruleLines={() => []}
    />
  </MemoryRouter>
);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const start = (key: string, rules: Partial<Board> = {}, players = 3) => {
  const view = render(pad(key, rules, players));
  press('Start');
  return view;
};
const choice = (label: string) => within(screen.getByRole('group', { name: label }));
const pick = (label: string, player: string) => fireEvent.click(choice(label).getByRole('button', { name: player }));
const names = (label: string) =>
  choice(label)
    .getAllByRole('button')
    .map((b) => b.textContent);
const saved = (key: string) =>
  JSON.parse(localStorage.getItem(`gameroom:score:card:${key}`)!) as { rounds: number[][]; ended?: boolean };
const add = () => screen.getByRole('button', { name: /^Add round/ });
const scores = () =>
  within(screen.getByRole('list', { name: 'Standings' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);
const button = (name: string) => screen.queryByRole('button', { name });

beforeEach(() => localStorage.clear());

describe('a picked round’s sums', () => {
  const picks = [{ points: 2 }, { points: 1 }];
  it('gives each named player their pick’s points and the rest none', () => {
    expect(pickScores(picks, [2, 0], 3)).toEqual([1, 0, 2]);
    expect(pickScores(picks, [1], 3)).toEqual([0, 2, 0]);
    expect(pickScores(picks, [null, null], 2)).toEqual([0, 0]);
  });
  it('reads back who a saved round named', () => {
    expect(namedIn(picks, [1, 0, 2])).toEqual([2, 0]);
    expect(namedIn(picks, [0, 2, 0])).toEqual([1, null]);
  });
  it('keeps a called end in a saved game, and only a called one', () => {
    const game = { names: ['a', 'b'], rounds: [[1, 0]], started: true };
    const seats = { min: 2, max: 4 };
    expect(readBoardSave({ ...game, ended: true }, seats)).toStrictEqual({ ...game, ended: true });
    expect(readBoardSave({ ...game, ended: 'yes' }, seats)).toStrictEqual(game);
  });
});

describe('which games pick a round', () => {
  it('knows a game by its slug, and a game inside it by both', () => {
    expect(cardKeyOf('dnup', undefined)).toBe('dnup');
    expect(cardKeyOf('dnup', '')).toBe('dnup');
    expect(cardKeyOf('card-deck', 'crazy-eights')).toBe('card-deck.crazy-eights');
  });
  it('asks Cards Against Humanity, For the Girls and dnup to name players, and Crazy Eights who went out', () => {
    expect(specFromScoreboard(OPEN, 'cards-against-humanity').picks?.map((p) => [p.label, p.points])).toEqual([
      ['Who won the black card?', 1],
    ]);
    expect(specFromScoreboard(OPEN, 'for-the-girls').picks?.map((p) => [p.label, p.points])).toEqual([
      ['Who won the round?', 1],
    ]);
    expect(specFromScoreboard(OPEN, 'dnup').picks?.map((p) => [p.label, p.points, p.from])).toEqual([
      ['Who went out first?', 2, undefined],
      ['Who went out second?', 1, 3],
    ]);
    expect(specFromScoreboard({ ...OPEN, wentOut: false }, 'card-deck.crazy-eights').wentOut).toBe(true);
    for (const key of ['cards-against-humanity', 'for-the-girls', 'dnup'])
      expect(specFromScoreboard({ ...OPEN, wentOut: true }, key).wentOut).toBe(false);
  });
  it('leaves every other game’s card as it is', () => {
    expect(specFromScoreboard(OPEN, 'uno')).toStrictEqual(OPEN);
  });
});

describe('naming who won', () => {
  it('takes one tap in place of a score each, and adds a point to that player', () => {
    start('cards-against-humanity');
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(add()).toBeDisabled();
    pick('Who won the black card?', 'Player 2');
    fireEvent.click(add());
    expect(saved('cards-against-humanity').rounds).toEqual([[0, 1, 0]]);
    expect(scores()).toEqual(['Player 1 0', 'Player 2 1', 'Player 3 0']);
    // The next round starts with nobody picked.
    expect(add()).toBeDisabled();
  });
  it('drops a player’s colour from their name on the chip once picked, so it reads on the fill', () => {
    start('cards-against-humanity');
    const chip = () => choice('Who won the black card?').getByText('Player 3');
    expect(chip()).toHaveClass('text-team-text-3');
    pick('Who won the black card?', 'Player 3');
    expect(chip()).not.toHaveClass('text-team-text-3');
  });
  it('wins at the card’s end score', () => {
    start('for-the-girls', { target: 2 });
    for (let i = 0; i < 2; i++) {
      pick('Who won the round?', 'Player 3');
      fireEvent.click(add());
    }
    expect(screen.getByText('Player 3 wins.')).toBeInTheDocument();
    expect(button('End game')).toBeNull();
  });
  it('opens a round to fix on the player it named', () => {
    start('cards-against-humanity');
    pick('Who won the black card?', 'Player 2');
    fireEvent.click(add());
    press('Fix round 1');
    expect(choice('Who won the black card?').getByRole('button', { name: 'Player 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    pick('Who won the black card?', 'Player 1');
    press('Save');
    expect(saved('cards-against-humanity').rounds).toEqual([[1, 0, 0]]);
  });
});

describe('a Crazy Eights game saved with typed scores', () => {
  const KEY = 'card-deck.crazy-eights';
  const game = { names: ['Ana', 'Ben', 'Cy'], rounds: [[0, 12, 30]], started: true };
  const load = () => {
    localStorage.setItem(`gameroom:score:card:${KEY}`, JSON.stringify(game));
    render(pad(KEY));
  };
  it('keeps its scores', () => {
    load();
    expect(scores()).toEqual(['Ana 0', 'Ben 12', 'Cy 30']);
  });
  it('asks who went out before a fixed round can be saved', () => {
    load();
    press('Fix round 1');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    pick('Who went out?', 'Ana');
    press('Save');
    expect(saved(KEY).rounds).toEqual([[-1, 12, 30]]);
    expect(scores()).toEqual(['Ana 42', 'Ben 0', 'Cy 0']);
  });
});

describe('dnup’s two places', () => {
  it('asks for second once first is named, without that player', () => {
    start('dnup');
    expect(screen.queryByRole('group', { name: 'Who went out second?' })).toBeNull();
    pick('Who went out first?', 'Player 2');
    expect(names('Who went out second?')).toEqual(['Player 1', 'Player 3']);
    expect(add()).toBeDisabled();
    pick('Who went out second?', 'Player 3');
    fireEvent.click(add());
    expect(saved('dnup').rounds).toEqual([[0, 2, 1]]);
  });
  it('asks second again when its player is named first instead, and keeps it otherwise', () => {
    start('dnup');
    pick('Who went out first?', 'Player 1');
    pick('Who went out second?', 'Player 2');
    pick('Who went out first?', 'Player 3');
    expect(add()).toBeEnabled();
    pick('Who went out first?', 'Player 2');
    expect(add()).toBeDisabled();
    expect(
      choice('Who went out second?')
        .getAllByRole('button')
        .filter((b) => b.getAttribute('aria-pressed') === 'true'),
    ).toEqual([]);
  });
  it('waits for a first place on a saved round of typed scores that names none', () => {
    const game = { names: ['Ana', 'Ben', 'Cy'], rounds: [[0, 1, 5]], started: true };
    localStorage.setItem('gameroom:score:card:dnup', JSON.stringify(game));
    render(pad('dnup'));
    press('Fix round 1');
    expect(screen.getByRole('group', { name: 'Who went out first?' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Who went out second?' })).toBeNull();
  });
  it('asks two players only who went out first', () => {
    start('dnup', {}, 2);
    pick('Who went out first?', 'Player 1');
    expect(screen.queryByRole('group', { name: 'Who went out second?' })).toBeNull();
    fireEvent.click(add());
    expect(saved('dnup').rounds).toEqual([[2, 0]]);
  });
});

describe('a game with no end score', () => {
  const win = (player: string) => {
    pick('Who won the black card?', player);
    fireEvent.click(add());
  };

  it('ends when the table says so, naming whoever leads', () => {
    start('cards-against-humanity');
    expect(button('End game')).toBeNull();
    win('Player 2');
    press('End game');
    expect(screen.getByText('Player 2 wins.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Who won the black card?' })).toBeNull();
    expect(button('End game')).toBeNull();
    expect(saved('cards-against-humanity').ended).toBe(true);
  });
  it('plays on from Keep playing, with every round kept', () => {
    start('cards-against-humanity');
    win('Player 2');
    press('End game');
    press('Keep playing');
    expect(screen.queryByText('Player 2 wins.')).toBeNull();
    expect(saved('cards-against-humanity')).not.toHaveProperty('ended');
    expect(saved('cards-against-humanity').rounds).toEqual([[0, 1, 0]]);
    expect(button('Undo last round')).not.toBeNull();
  });
  it('is still over after a reload', () => {
    const view = start('cards-against-humanity');
    win('Player 3');
    press('End game');
    view.unmount();
    render(pad('cards-against-humanity'));
    expect(screen.getByText('Player 3 wins.')).toBeInTheDocument();
  });
  it('starts the next game not ended', () => {
    start('cards-against-humanity');
    win('Player 1');
    press('End game');
    press('New game');
    press('Start over');
    press('Start');
    win('Player 1');
    expect(screen.queryByText('Player 1 wins.')).toBeNull();
  });
  it('stays ended when a round is fixed', () => {
    start('cards-against-humanity');
    win('Player 2');
    press('End game');
    press('Fix round 1');
    pick('Who won the black card?', 'Player 1');
    press('Save');
    expect(screen.getByText('Player 1 wins.')).toBeInTheDocument();
    expect(saved('cards-against-humanity').ended).toBe(true);
  });
  it('is on again once every round is deleted', () => {
    start('cards-against-humanity');
    win('Player 2');
    press('End game');
    press('Fix round 1');
    press('Delete');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByText(/wins\.|tie for the win/)).toBeNull();
    win('Player 3');
    expect(screen.queryByText('Player 3 wins.')).toBeNull();
    expect(button('End game')).not.toBeNull();
  });
  it('offers no End game while a round is fixed', () => {
    start('cards-against-humanity');
    win('Player 2');
    press('Fix round 1');
    expect(button('End game')).toBeNull();
  });
  it('offers no End game where a score or a round count ends it', () => {
    start('cards-against-humanity', { rounds: 3 });
    win('Player 1');
    expect(button('End game')).toBeNull();
  });
  it('offers no End game short of an end score', () => {
    start('cards-against-humanity', { target: 5 });
    win('Player 1');
    expect(button('End game')).toBeNull();
  });
  it('offers it to typed scores too', () => {
    start('some-game', {}, 2);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 1' }), { target: { value: '4' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: '9' } });
    fireEvent.click(add());
    press('End game');
    expect(screen.getByText('Player 2 wins.')).toBeInTheDocument();
  });
});

describe('Crazy Eights', () => {
  it('gives whoever went out what the others are left holding', () => {
    start('card-deck.crazy-eights', {}, 2);
    pick('Who went out?', 'Player 1');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Player 2' }), { target: { value: '12' } });
    fireEvent.click(add());
    expect(scores()).toEqual(['Player 1 12', 'Player 2 0']);
  });
});

describe('the review sheet’s preview', () => {
  it('asks what the game’s own pad asks', () => {
    render(
      <MemoryRouter>
        <CalculatorPreview card={OPEN} name="dnup" cardKey="dnup" />
      </MemoryRouter>,
    );
    press('Start');
    expect(screen.getByRole('group', { name: 'Who went out first?' })).toBeInTheDocument();
  });
});

describe('a turn row’s icon', () => {
  const kind = (id: string, to: 'self' | 'other' | 'minus') => ({ id, label: id, note: '', points: 1, to });
  const rules: TeamGameRules = {
    name: 'Teams',
    unit: 'points',
    seconds: 60,
    turns: 3,
    turnsLabel: 'Turns',
    kinds: [kind('Got', 'self'), kind('Buzzed', 'other'), kind('Skipped', 'minus')],
    rules: [],
  };
  const icons = (over: Partial<TeamGameRules> = {}) => {
    const { container } = render(
      <MemoryRouter>
        <TeamPad game="teams" rules={{ ...rules, ...over }} />
      </MemoryRouter>,
    );
    press('Start');
    return ['Got', 'Buzzed', 'Skipped'].map((label) => {
      const row = screen.getByRole('button', { name: `More ${label}` }).closest('.min-h-11.justify-between')!;
      expect(container).toContainElement(row as HTMLElement);
      return row.querySelector('svg')!.getAttribute('class')!;
    });
  };

  it('says where the row’s points go', () => {
    const [own, other, lost] = icons();
    expect(own).toContain('text-ok-fg');
    expect(other).toContain('text-error-fg');
    expect(lost).toContain('text-text3');
  });
  it('is cards for a game that counts cards', () => {
    expect(icons({ unit: 'cards' })[0]).toContain('text-blue');
  });
});
