// Love Letter's favor tokens, for the token pad (components/TokenPad.tsx).
// The counts that win by number of players are TOKEN_GAMES' in
// data/scoreCalculators.ts, which says in `rule` what this scores.
import { TOKEN_GAMES, type TokenGameId } from '../data/scoreCalculators';

/** The tokens that win a game of `players`. */
export function tokensToWin(game: TokenGameId, players: number): number {
  return TOKEN_GAMES[game].toWin[players];
}

export interface TokenStanding {
  /** The tokens that win this game. */
  target: number;
  /** Whoever has enough tokens: more than one when a round was shared. */
  winners: number[];
  /** Whoever has the most tokens, while no one has won yet (none before the first token). */
  leaders: number[];
  over: boolean;
}

/** Where a game of tokens stands: who has won, or who leads. */
export function tokenStanding(game: TokenGameId, tokens: readonly number[]): TokenStanding {
  const target = tokensToWin(game, tokens.length);
  const winners = tokens.flatMap((t, i) => (t >= target ? [i] : []));
  const best = Math.max(...tokens);
  const leaders = best > 0 ? tokens.flatMap((t, i) => (t === best ? [i] : [])) : [];
  return { target, winners, leaders, over: winners.length > 0 };
}

/** Whether saved tokens are what the pad could have written for these `players`. */
export function isTokens(game: TokenGameId, players: number, v: unknown): v is number[] {
  if (!Array.isArray(v) || v.length !== players) return false;
  const target = tokensToWin(game, players);
  const tokens: unknown[] = v;
  return tokens.every((t) => typeof t === 'number' && Number.isSafeInteger(t) && t >= 0 && t <= target);
}
