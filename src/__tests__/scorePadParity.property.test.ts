// @vitest-environment node
// The stored score cards moving off the code pads (#575, test-fixtures/score-pads.json)
// score every hand as the code did.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import cards from '../../test-fixtures/score-pads.json';
import type { CalculatorJson } from '../data/gameCards';
import { CARD_GAMES, TOKEN_GAMES } from '../data/scoreCalculators';
import { readCard } from '../data/gameCards';
import { outcome, roundIssue, scoreRounds, type Round } from '../utils/cardGameScores';
import { boardStanding, handIssue, moonScores, moonShooter, wentOutScores, WENT_OUT } from '../utils/generatedPads';
import { scoreHands, type HandEntry, type Hands } from '../utils/handScore';

const card = (key: keyof typeof cards) => cards[key] as unknown as CalculatorJson;
const count = (max: number) => fc.integer({ min: 0, max });

describe('stored scoreboards', () => {
  it('scores a hand someone went out of as the code pad does', () => {
    fc.assert(
      fc.property(fc.array(count(999), { minLength: 2, maxLength: 10 }), fc.nat(), (hands, n) => {
        const out = n % hands.length;
        const saved = hands.map((h, i) => (i === out ? WENT_OUT : h));
        const code = scoreRounds([{ game: 'uno', out, hands }], hands.length).points[0];
        expect(wentOutScores(saved)).toEqual(code);
      }),
    );
  });

  it('scores a shot moon as the code pad does, and reads it back', () => {
    fc.assert(
      fc.property(fc.integer({ min: 3, max: 5 }), fc.nat(), (players, n) => {
        const moon = n % players;
        const stored = moonScores(players, moon, 26);
        const code = scoreRounds([{ game: 'hearts', moon, taken: Array(players).fill(0) }], players).points[0];
        expect(stored).toEqual(code);
        expect(moonShooter(stored, 26)).toBe(moon);
      }),
    );
  });
});

describe('stored hands cards', () => {
  const scored = (key: keyof typeof cards, entries: HandEntry[]) => scoreHands(card(key) as Hands, entries);

  it('scores Spades as the code pad does, bags and all', () => {
    const four = fc.tuple(count(13), count(13), count(13), count(13));
    fc.assert(
      fc.property(fc.array(fc.record({ bids: four, tricks: four }), { maxLength: 12 }), (hands) => {
        const code = scoreRounds(
          hands.map((h): Round => ({ game: 'spades', ...h })),
          2,
        );
        const stored = scored(
          'card-deck|spades|calculator',
          hands.map((h) => ({ hand: {}, seats: h.bids.map((bid, s) => ({ bid, tricks: h.tricks[s]! })) })),
        );
        expect(stored.totals).toEqual(code.totals);
        expect(stored.carry.bags ?? [0, 0]).toEqual(code.bags ?? [0, 0]);
      }),
    );
  });

  it('scores Euchre as the code pad does', () => {
    const hand = fc.record({ makers: fc.constantFrom(0 as const, 1 as const), tricks: count(5), alone: fc.boolean() });
    fc.assert(
      fc.property(fc.array(hand, { maxLength: 12 }), (hands) => {
        const code = scoreRounds(
          hands.map((h): Round => ({ game: 'euchre', ...h })),
          2,
        );
        const stored = scored(
          'card-deck|euchre|calculator',
          hands.map((h) => ({
            hand: { makers: h.makers, tricks: h.tricks, alone: Number(h.alone) },
            seats: [{}, {}, {}, {}],
          })),
        );
        expect(stored.totals).toEqual(code.totals);
      }),
    );
  });
});

type Board = Extract<CalculatorJson, { type: 'scoreboard' }>;

describe('every card to be stored', () => {
  it('is one the page can read', () => {
    for (const [key, body] of Object.entries(cards)) {
      const kind = key.slice(key.lastIndexOf('|') + 1) as 'calculator' | 'scoring';
      expect(readCard(kind, JSON.stringify(body)), key).not.toBeNull();
    }
  });

  it.each(['uno', 'rummy', 'hearts', 'golf'] as const)('ends %s and picks its winner as the code pad does', (game) => {
    const key = game === 'uno' ? 'uno|calculator' : (`card-deck|${game}|calculator` as const);
    const board = card(key as keyof typeof cards) as Board;
    fc.assert(
      fc.property(fc.array(fc.array(count(200), { minLength: 4, maxLength: 4 }), { maxLength: 20 }), (rounds) => {
        const stored = boardStanding(board, rounds, 4);
        const code = outcome(CARD_GAMES[game].goal, stored.totals, rounds.length);
        expect(stored.over).toBe(code.over);
        if (rounds.length > 0) expect(stored.leaders).toEqual(code.leaders);
      }),
    );
  });

  it('needs the tokens to win Love Letter that the code pad does', () => {
    const board = card('love-letter|calculator') as Board;
    for (const [players, tokens] of Object.entries(TOKEN_GAMES['love-letter'].toWin))
      expect(board.targetByCount?.find((t) => t.players === Number(players))?.target, players).toBe(tokens);
  });

  it('warns about a Hearts hand, filled or not, whenever the code pad does', () => {
    const box = fc.oneof(fc.constant(''), count(30).map(String), fc.constantFrom('13', '26'));
    fc.assert(
      fc.property(fc.array(box, { minLength: 4, maxLength: 4 }), (typed) => {
        // Nothing typed can't be added by either pad.
        fc.pre(typed.some((t) => t !== ''));
        const taken = typed.map((t) => Number(t));
        const partial = typed.includes('') && taken.reduce((a, b) => a + b, 0) < 26;
        const code = partial ? null : roundIssue({ game: 'hearts', moon: null, taken });
        const stored = handIssue(typed, { points: 26, moon: true });
        expect(stored === null).toBe(code === null);
        expect(stored?.includes('shoot the moon') ?? false).toBe(code?.includes('shoot the moon') ?? false);
      }),
    );
  });
});
