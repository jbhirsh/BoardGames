// Which wishlist section a game goes under (#290's part 2b), worked out from
// what BoardGameGeek says about it rather than asked of the owner. The rule,
// first match wins:
//
//   1. at most 2 players                         → Two-Player
//   2. BGG's "Party Game" category, or 8+ players → Party & Card
//   3. weight 3.25 or more                       → Heavy Strategy
//   4. BGG's "Cooperative Game" mechanic         → Cooperative
//   5. otherwise                                 → Strategy
//
// Run against the 39 entries the owner sorted by hand, it files 37 as she
// did (3.4 filed 36: Terraforming Mars, at 3.27, fell out of Heavy). The two
// it misses (Don't Nod Unless, The Mind) no threshold fixes; the owner moves
// a miss with Edit. Pure: tests drive it directly.

import type { COLLECTION_GROUPS } from '../_db/collectionRules.js';
import type { WishlistSection } from './limits.js';

type CollectionGroup = (typeof COLLECTION_GROUPS)[number];

/** The weight from which a game is Heavy Strategy. */
export const HEAVY_FROM = 3.25;

/** What the rule reads: BGG's most players, weight, and its categories and mechanics as BGG names them. */
export interface SectionInput {
  max: number;
  weight?: number;
  categories: readonly string[];
  mechanics: readonly string[];
}

export function inferSection({ max, weight, categories, mechanics }: SectionInput): WishlistSection {
  if (max <= 2) return 'two-player';
  if (categories.includes('Party Game') || max >= 8) return 'party';
  if (weight !== undefined && weight >= HEAVY_FROM) return 'heavy';
  if (mechanics.includes('Cooperative Game')) return 'coop';
  return 'strategy';
}

/** What the owner's edit gives the rules: a game's players, longest playing time and keywords. */
export interface EditedFacts {
  max: number;
  mins: number;
  kw: readonly string[];
}

/** From this many minutes a Strategy game is Heavy Strategy. */
const HEAVY_MINUTES = 120;

/**
 * The wishlist section of a game the owner edited (#456): no one files a
 * game by hand now, so it follows the same order as `inferSection`, read
 * from what the owner can see on the sheet. First match wins:
 *
 *   1. at most 2 players                          → Two-Player
 *   2. Cooperative                                → Cooperative
 *   3. Party, Family, Word, Social, Bluffing,
 *      Physical, or 8+ players                    → Party & Card
 *   4. Strategy, and 120 minutes or more          → Heavy Strategy
 *   5. otherwise                                  → Strategy
 */
export function inferSectionFromEdit({ max, mins, kw }: EditedFacts): WishlistSection {
  const has = (...ids: string[]) => ids.some((id) => kw.includes(id));
  if (max <= 2) return 'two-player';
  if (has('cooperative')) return 'coop';
  if (max >= 8 || has('party', 'family', 'word', 'social', 'bluffing', 'active')) return 'party';
  if (has('strategy') && mins >= HEAVY_MINUTES) return 'heavy';
  return 'strategy';
}

/**
 * The collection group (the group sort's heading) of a game the owner moves
 * in or edits, from the same facts. First match wins:
 *
 *   1. Cooperative                                → Cooperative
 *   2. Word                                       → Word & Clue
 *   3. Deduction, Bluffing, Social                → Social Deduction
 *   4. Party, Family, Physical, Creative, Team    → Party & Active
 *   5. otherwise                                  → Strategy
 */
export function inferGroup({ kw }: Pick<EditedFacts, 'kw'>): CollectionGroup {
  const has = (...ids: string[]) => ids.some((id) => kw.includes(id));
  if (has('cooperative')) return 'coop';
  if (has('word')) return 'word';
  if (has('deduction', 'bluffing', 'social')) return 'social';
  if (has('party', 'family', 'active', 'creative', 'team')) return 'party';
  return 'strat';
}
