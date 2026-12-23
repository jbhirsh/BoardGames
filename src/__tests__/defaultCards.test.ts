// @vitest-environment node
// The default Games answer's stored cards (ci#362): the visual coverage crawl can only open what the
// answer holds, so each kind of card and of calculator, and each kind of ending, has a game here.

import { describe, expect, it } from 'vitest';
import { GAMES_WITH_CARDS } from '../../e2e/cards';
import { GAMES_ANSWER } from '../../e2e/games';
import { SCORE_PAD_CARDS } from '../../test-fixtures/scorePadCards';

const cards = GAMES_WITH_CARDS.games.cards;
const bodies = (kind: string) =>
  cards.filter((c: { kind: string }) => c.kind === kind).map((c): unknown => JSON.parse(c.body));
const known = new Set(
  [...GAMES_ANSWER.games.collection, ...GAMES_ANSWER.games.wishlist].map((g: { id: string }) => g.id),
);

describe('the default answer’s cards', () => {
  it('gives every made-up game that has more than a setup card all four, and names only games the answer holds', () => {
    const byGame = new Map<string, string[]>();
    for (const c of cards) byGame.set(c.gameId, [...(byGame.get(c.gameId) ?? []), c.kind]);
    expect([...byGame.values()].filter((own) => own.length === 4).length).toBeGreaterThanOrEqual(5);
    for (const [gameId, own] of byGame) {
      expect(known.has(gameId.split('.')[0]!), gameId).toBe(true);
      // The score cards of the pads once in code are the live ones, which come with no How to play card.
      if (!SCORE_PAD_CARDS.some((c) => c.gameId === gameId) && own.some((kind) => kind !== 'setup'))
        expect([...own].sort()).toEqual(['calculator', 'howto', 'scoring', 'setup']);
    }
  });

  it('has a game for each kind of calculator', () => {
    const kinds = new Set(
      bodies('calculator').map((b) => (b as { kind?: string; type?: string }).kind ?? (b as { type?: string }).type),
    );
    expect(kinds.size).toBe(7);
  });

  it('has a win, a loss, an ending that is neither and a point line among its scoring rules', () => {
    const outcomes = new Set(
      bodies('scoring').flatMap((b) => (b as { rules: { outcome: string | null }[] }).rules.map((r) => r.outcome)),
    );
    expect(outcomes).toEqual(new Set(['win', 'lose', 'neither', null]));
  });
});
