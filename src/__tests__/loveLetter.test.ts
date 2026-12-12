// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { TOKEN_GAMES } from '../data/scoreCalculators';
import { isTokens, tokenStanding, tokensToWin } from '../utils/loveLetter';

describe("Love Letter's tokens", () => {
  // The table on rulebook p. 7: players 2 to 6 need 6, 5, 4, 3, 3 tokens.
  it.each([
    [2, 6],
    [3, 5],
    [4, 4],
    [5, 3],
    [6, 3],
  ])('%i players need %i tokens to win', (players, tokens) => {
    expect(tokensToWin('love-letter', players)).toBe(tokens);
  });

  it('has a count for every number of players the pad seats, and states each in its rule', () => {
    const rules = TOKEN_GAMES['love-letter'];
    for (let n = rules.minPlayers; n <= rules.maxPlayers; n++) expect(rules.toWin[n]).toBeGreaterThan(0);
    expect(rules.rules.map((r) => r.text).join(' ')).toContain('6 with 2 players, 5 with 3, 4 with 4, 3 with 5 or 6');
  });

  it('names the leader before anyone has won, and nobody before the first token', () => {
    expect(tokenStanding('love-letter', [0, 0, 0, 0])).toEqual({ target: 4, winners: [], leaders: [], over: false });
    expect(tokenStanding('love-letter', [2, 3, 3, 0])).toEqual({
      target: 4,
      winners: [],
      leaders: [1, 2],
      over: false,
    });
  });

  it('ends the game when a player has enough tokens for the number of players', () => {
    expect(tokenStanding('love-letter', [3, 3, 3]).over).toBe(false); // 3 players need 5
    expect(tokenStanding('love-letter', [3, 3, 3, 3, 3]).over).toBe(true); // 5 players need 3
    expect(tokenStanding('love-letter', [4, 1, 0, 2])).toMatchObject({ over: true, winners: [0] });
  });

  it('lets several players win together, as a shared round allows', () => {
    expect(tokenStanding('love-letter', [4, 4, 1, 0])).toMatchObject({ over: true, winners: [0, 1] });
  });

  it('loads only what the pad could have written', () => {
    expect(isTokens('love-letter', 4, [0, 1, 2, 4])).toBe(true);
    expect(isTokens('love-letter', 4, [0, 1, 2])).toBe(false);
    expect(isTokens('love-letter', 4, [0, 1, 2, 5])).toBe(false);
    expect(isTokens('love-letter', 4, [0, 1, -1, 2])).toBe(false);
    expect(isTokens('love-letter', 4, [0, 1, 1.5, 2])).toBe(false);
    expect(isTokens('love-letter', 4, 'tokens')).toBe(false);
  });
});
