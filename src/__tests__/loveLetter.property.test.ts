// @vitest-environment node
// Property tests (fast-check) for Love Letter's token arithmetic and for the
// pad's loader, over generated tables rather than hand-picked ones. A failure
// prints the seed and the shrunk counterexample.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { isTokens, tokenStanding, tokensToWin } from '../utils/loveLetter';

const players = fc.integer({ min: 2, max: 6 });
const tokensFor = (n: number) =>
  fc.array(fc.integer({ min: 0, max: tokensToWin('love-letter', n) }), { minLength: n, maxLength: n });
const table = players.chain((n) => tokensFor(n));

describe('Love Letter standings', () => {
  it('never throws, and ends exactly when someone has enough tokens', () => {
    fc.assert(
      fc.property(table, (tokens) => {
        const s = tokenStanding('love-letter', tokens);
        expect(s.over).toBe(tokens.some((t) => t >= s.target));
        expect(s.winners.every((i) => tokens[i] >= s.target)).toBe(true);
        expect(s.winners.length > 0).toBe(s.over);
      }),
    );
  });

  it('names as leaders only those with the most tokens, and none before the first token', () => {
    fc.assert(
      fc.property(table, (tokens) => {
        const { leaders } = tokenStanding('love-letter', tokens);
        const best = Math.max(...tokens);
        expect(leaders.every((i) => tokens[i] === best)).toBe(true);
        expect(leaders.length === 0).toBe(best === 0);
      }),
    );
  });

  it('loads what it could have saved, and nothing of another size', () => {
    fc.assert(
      fc.property(players, fc.anything(), (n, junk) => {
        fc.pre(!(Array.isArray(junk) && junk.length === n && junk.every((t: unknown) => Number.isSafeInteger(t))));
        expect(isTokens('love-letter', n, junk)).toBe(false);
      }),
    );
    fc.assert(
      fc.property(table, (tokens) => {
        expect(isTokens('love-letter', tokens.length, tokens)).toBe(true);
        expect(isTokens('love-letter', tokens.length === 6 ? 5 : tokens.length + 1, tokens)).toBe(false);
      }),
    );
  });
});
