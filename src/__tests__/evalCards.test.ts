// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  allRight,
  CARDS_GAMES,
  formatScorecard,
  problemsOf,
  type CardsResult,
  type Expect,
} from '../../eval/cards/grading';
import { main } from '../../eval/cards/run';

const draftedBy = vi.hoisted(() => ({ fn: vi.fn<(name: string) => Promise<unknown>>() }));
const closed = vi.hoisted(() => vi.fn<() => void>());
vi.mock('../../api/_lib/cardDraft.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/_lib/cardDraft.ts')>()),
  cardsFrom: (_ask: unknown, source: { name: string }) => draftedBy.fn(source.name),
}));
vi.mock('../../eval/rulesDb.ts', () => ({
  openRulesText: async () => ({
    reader: { texts: async (keys: string[]) => new Map(keys.map((k) => [k, `[Page 1]\n${k} rules.`])) },
    close: closed,
  }),
}));

// The cards eval (eval/cards/): what each game must come out as and how a drafted calculator is held to it.

const result = (over: Partial<CardsResult> = {}): CardsResult => ({
  game: 'uno',
  ms: 1200,
  problems: [],
  error: null,
  ...over,
});

describe('the games', () => {
  it('are ten, each from a rulebook of its own, the sub-games with their part', () => {
    expect(CARDS_GAMES).toHaveLength(10);
    expect(new Set(CARDS_GAMES.map((g) => g.key)).size).toBe(10);
    expect(CARDS_GAMES.filter((g) => g.part !== '').map((g) => g.key)).toEqual([
      'card-deck.euchre',
      'card-deck.spades',
      'card-deck.hearts',
      'card-deck.golf',
    ]);
  });
});

describe('problemsOf', () => {
  const scoreboard = { type: 'scoreboard', target: 500, direction: 'high', rounds: null };
  it('finds nothing wrong with a calculator that is what the pad says', () => {
    expect(problemsOf(scoreboard, { type: 'scoreboard', target: 500, direction: 'high' })).toEqual([]);
    expect(problemsOf(scoreboard, { type: 'scoreboard' })).toEqual([]);
  });
  it('says when there is no calculator, or one of another type', () => {
    expect(problemsOf(null, { type: 'hands' })).toEqual(['no calculator was drafted']);
    expect(problemsOf(scoreboard, { type: 'hands' })).toEqual(['it is a scoreboard, not a hands']);
    expect(problemsOf({}, { type: 'hands' })).toEqual(['it is a card with no type, not a hands']);
  });
  it('says each number that differs', () => {
    expect(problemsOf(scoreboard, { type: 'scoreboard', target: 100, direction: 'low', rounds: 9 })).toEqual([
      'the target is 500, not 100',
      'the direction is high, not low',
      'the rounds is null, not 9',
    ]);
  });
  it('holds a target for each count to the pairs, in order', () => {
    const expect_: Expect = {
      type: 'scoreboard',
      targetByCount: [
        [2, 6],
        [3, 5],
      ],
    };
    const card = (t: { players: number; target: number }[] | null) => ({ type: 'scoreboard', targetByCount: t });
    expect(
      problemsOf(
        card([
          { players: 2, target: 6 },
          { players: 3, target: 5 },
        ]),
        expect_,
      ),
    ).toEqual([]);
    expect(problemsOf(card([{ players: 2, target: 6 }]), expect_)).toEqual([
      'the targets by count are "2:6", not "2:6 3:5"',
    ]);
    expect(problemsOf(card(null), expect_)).toEqual(['the targets by count are "", not "2:6 3:5"']);
  });
  it('holds kinds, categories and a counter to what the pad has', () => {
    expect(problemsOf({ type: 'teams', kinds: [1] }, { type: 'teams', kinds: 2 })).toEqual([
      'it has 1 kinds of point, fewer than 2',
    ]);
    expect(problemsOf({ type: 'teams' }, { type: 'teams', kinds: 1 })).toEqual([
      'it has 0 kinds of point, fewer than 1',
    ]);
    expect(problemsOf({ type: 'teams', kinds: [1, 2] }, { type: 'teams', kinds: 2 })).toEqual([]);
    expect(problemsOf({ type: 'categories', categories: [1, 2, 3] }, { type: 'categories', categories: 4 })).toEqual([
      'the categories is 3, not 4',
    ]);
    const hands = { type: 'hands', counters: [{ at: 10, points: -100 }] };
    expect(problemsOf(hands, { type: 'hands', counter: { at: 10, points: -100 } })).toEqual([]);
    expect(problemsOf(hands, { type: 'hands', counter: { at: 10, points: -50 } })).toEqual([
      'it has no counter at 10 giving -50',
    ]);
    expect(problemsOf({ type: 'hands' }, { type: 'hands', counter: { at: 10, points: -50 } })).toEqual([
      'it has no counter at 10 giving -50',
    ]);
  });
});

describe('the scorecard', () => {
  it('counts the games that came out right, an error or a problem failing one', () => {
    const results = [result(), result({ game: 'euchre', problems: ['x'] }), result({ game: 'golf', error: 'boom' })];
    expect(allRight(results)).toBe(false);
    expect(allRight([result()])).toBe(true);
    const card = formatScorecard(results);
    expect(card).toContain('PASS  uno');
    expect(card).toContain('FAIL  euchre');
    expect(card).toContain('x');
    expect(card).toContain('boom');
    expect(card).toContain('1 of 3 games came out as their pad has them.');
  });
});

describe('main', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it('takes no arguments', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await main(['--all'])).toBe(1);
    expect(err).toHaveBeenCalledWith('npm run eval:cards takes no arguments (got --all)');
  });
  it('says so when no key is set', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await main([])).toBe(1);
    expect(err.mock.calls[0]?.[0]).toContain('ANTHROPIC_API_KEY');
  });
  describe('with the games drafted', () => {
    /** A calculator that is just what the pad says, for the game of that name. */
    const right = (name: string) => {
      const game = CARDS_GAMES.find((g) => g.name === name)!;
      const e = game.expect;
      return {
        cards: {
          scoring: { rules: [{ outcome: 'win' }] },
          calculator: {
            type: e.type,
            target: e.target,
            direction: e.direction,
            rounds: e.rounds ?? null,
            targetByCount: e.targetByCount?.map(([players, target]) => ({ players, target })),
            kinds: Array.from({ length: e.kinds ?? 0 }),
            categories: Array.from({ length: e.categories ?? 0 }),
            counters: e.counter ? [e.counter] : [],
          },
        },
      };
    };
    const quiet = () => {
      vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      closed.mockClear();
      return log;
    };
    it('passes when every game comes out as its pad, and lets the rulebooks go', async () => {
      const log = quiet();
      draftedBy.fn.mockImplementation(async (name) => right(name));
      expect(await main([])).toBe(0);
      expect(closed).toHaveBeenCalledTimes(1);
      expect(log.mock.calls.map((c) => String(c[0])).join('\n')).toContain('10 of 10 games came out');
    });
    it('fails for a game with no rule that ends the game, one that errors, and one that is wrong', async () => {
      const log = quiet();
      draftedBy.fn.mockImplementation(async (name) => {
        if (name === 'Uno') return { cards: { ...right(name).cards, scoring: { rules: [{ outcome: null }] } } };
        if (name === 'Taboo') throw new Error('boom');
        if (name === 'Golf') return { cards: {} };
        return right(name);
      });
      expect(await main([])).toBe(1);
      const out = log.mock.calls.map((c) => String(c[0])).join('\n');
      expect(out).toContain('its scoring rules have no rule that ends the game');
      expect(out).toContain('boom');
      expect(out).toContain('no calculator was drafted');
      expect(out).toContain('7 of 10 games came out');
      expect(closed).toHaveBeenCalledTimes(1);
    });
  });
});
