import type { FilterState, Game, SubGame } from '../data/types';
import { parseSearch } from './searchQuery';
import { fitsTable, isDeck, tableFiltered, tableOf } from './filterGames';
import { fittingSubgames } from './subgames';

/** What "Pick for us" offers: a game, and the game inside it to play when that's what fits. */
export interface Pick {
  game: Game;
  sub?: SubGame;
}

/**
 * A picked game made playable: decks always pick a fitting game. A game fitting only via an add-on
 * names it, except extensions. Else itself.
 */
export function resolvePick(game: Game, state: FilterState, random: () => number = Math.random): Pick {
  const subs = game.subgames ?? [];
  if (subs.length === 0) return { game };
  const table = tableOf(state);
  const fitting = fittingSubgames(subs, table);
  // A search that named games inside this one ("Euchre", "Seafarers") picks among those.
  const { phrases } = parseSearch(state.search);
  const named = phrases.length > 0 ? fitting.filter((s) => phrases.every((q) => s.name.toLowerCase().includes(q))) : [];
  if (named.length > 0) return { game, sub: named[Math.floor(random() * named.length)] };
  if (!isDeck(subs) && (!tableFiltered(table) || fitsTable(game, table))) return { game };
  if (fitting.length === 0) return { game };
  return { game, sub: fitting[Math.floor(random() * fitting.length)] };
}

/**
 * The slugs offered before that still count, so the draw works through `pool` before repeating.
 * Once all in it have come up, they start over, keeping only the last, unless it's alone. Games
 * the pool leaves out stay offered.
 */
export function offeredIn(
  pool: readonly Game[],
  offered: ReadonlySet<string>,
  last: string | null,
): ReadonlySet<string> {
  if (pool.length === 0 || pool.some((g) => !offered.has(g.slug))) return offered;
  const kept = new Set(offered);
  for (const g of pool) kept.delete(g.slug);
  if (last !== null && pool.length > 1 && pool.some((g) => g.slug === last)) kept.add(last);
  return kept;
}
