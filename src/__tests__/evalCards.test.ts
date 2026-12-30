// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  allRight,
  CARDS_GAMES,
  formatScorecard,
  problemsOf,
  setupProblemsOf,
  type CardsResult,
  type Expect,
} from '../../eval/cards/grading';
import { sentencePages } from '../../api/_lib/cardSentences';
import { main } from '../../eval/cards/run';
import type Anthropic from '@anthropic-ai/sdk';

const draftedBy = vi.hoisted(() => ({ fn: vi.fn<(name: string) => Promise<unknown>>() }));
vi.mock('../../api/_lib/cardDraft.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/_lib/cardDraft.ts')>()),
  cardsFrom: (_ask: unknown, source: { name: string }) => draftedBy.fn(source.name),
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
  it('are six, one for each calculator type and a second scoreboard, one with its setup card', () => {
    expect(CARDS_GAMES).toHaveLength(6);
    expect(new Set(CARDS_GAMES.map((g) => g.expect.type))).toEqual(
      new Set(['scoreboard', 'hands', 'teams', 'sheet', 'categories']),
    );
    expect(CARDS_GAMES.filter((g) => g.setup).map((g) => g.name)).toEqual(['Lantern Walk']);
  });
  it('cut the setup sentence across the pages its game names, the running header and page numbers aside', () => {
    const game = CARDS_GAMES.find((g) => g.setup)!;
    const pages = sentencePages(game.book);
    const after = game.setup!.cutAfter;
    expect(pages.get(after)?.at(-1)).toBe('Then each player takes one brass key and places it beside');
    expect(pages.get(after + 1)?.[0]).toBe('their own gate, where it stays until the first street is finished.');
  });
});

describe('setupProblemsOf', () => {
  const want = { counts: [2, 3], cutAfter: 2 };
  it('finds nothing wrong with a card that has a count step, a first player and the cut sentence', () => {
    const lines = [{ counts: [2] }, { starts: true }, { sources: [{ page: 2, endPage: 3 }] }];
    expect(setupProblemsOf({ counts: [2, 3], lines }, want)).toEqual([]);
  });
  it('says each thing a card lacks', () => {
    expect(setupProblemsOf(null, want)).toEqual(['no setup card was drafted']);
    expect(setupProblemsOf({}, want)).toEqual([
      'the player counts are "", not "2 3"',
      'no step is for some player counts only',
      'no step says who goes first',
      'no step cites pages 2 and 3 together',
    ]);
    const lines = [{ counts: null, starts: true, sources: [{ page: 2 }, { page: 1, endPage: 2 }] }];
    expect(setupProblemsOf({ counts: [2], lines }, want)).toEqual([
      'the player counts are "2", not "2 3"',
      'no step is for some player counts only',
      'no step cites pages 2 and 3 together',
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
    expect(card).toContain('1 of 3 games came out as their rulebooks have them.');
  });
});

describe('main', () => {
  // No API sign-in, whatever this machine has: a run is on the plan alone.
  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('ANTHROPIC_FEDERATION_RULE_ID', '');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it('takes no arguments', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await main(['--all'])).toBe(1);
    expect(err).toHaveBeenCalledWith('npm run eval:cards takes no arguments (got --all)');
  });
  it('signs in to the API before drafting, and stops when that fails', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const retrieve = vi.fn(() => {
      return Promise.reject(new Error('token expired'));
    });
    const api = { models: { retrieve } } as unknown as Anthropic;
    expect(await main([], undefined, () => api)).toBe(1);
    expect(err).toHaveBeenCalledWith('Could not sign in to Claude (api key): token expired');
  });
  describe('with the games drafted', () => {
    /** A calculator that is just what the pad says, for the game of that name. */
    const right = (name: string) => {
      const game = CARDS_GAMES.find((g) => g.name === name)!;
      const e = game.expect;
      return {
        cards: {
          setup: {
            counts: game.setup?.counts,
            lines: [{ counts: [2], starts: true, sources: [{ page: 2, endPage: 3 }] }],
          },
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
        unsourced: [{ kind: 'calculator', text: `${name} jar`, reason: 'its rate is half given' }],
      };
    };
    const quiet = () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      return log;
    };
    it('passes when every game comes out as its rulebook has it', async () => {
      const log = quiet();
      draftedBy.fn.mockImplementation((name) => Promise.resolve(right(name)));
      expect(await main([])).toBe(0);
      expect(log.mock.calls.map((c) => String(c[0])).join('\n')).toContain('6 of 6 games came out');
      expect(log.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain('left out');
    });
    it('fails for a game with no rule that ends the game, one that errors, and one that is wrong', async () => {
      const log = quiet();
      draftedBy.fn.mockImplementation((name) => {
        if (name === 'Mud Stomp')
          return Promise.resolve({
            ...right(name),
            cards: { ...right(name).cards, scoring: { rules: [{ outcome: null }] } },
          });
        if (name === 'Four Jars') return Promise.reject(new Error('boom'));
        if (name === 'Lantern Walk') return Promise.resolve({ cards: {}, unsourced: [] });
        return Promise.resolve(right(name));
      });
      expect(await main([])).toBe(1);
      const out = log.mock.calls.map((c) => String(c[0])).join('\n');
      expect(out).toContain('its scoring rules have no rule that ends the game');
      expect(out).toContain('left out of calculator: "Mud Stomp jar" (its rate is half given)');
      expect(out).toContain('boom');
      expect(out).toContain('no calculator was drafted');
      expect(out).toContain('no setup card was drafted');
      expect(out).toContain('3 of 6 games came out');
    });
  });
});
