// A wishlist game's section (#290), from BGG, first match:
//
//   1. at most 2 players: Two-Player
//   2. "Party Game" category or 8+ players: Party & Card
//   3. weight 3.25+: Heavy Strategy
//   4. "Cooperative Game": Cooperative
//   5. else Strategy
//
// Matches 37 of the owner's 39 hand-sorted entries; 3.4 loses Terraforming Mars (3.27). Edit
// fixes misses.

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
  if ((weight ?? 0) >= HEAVY_FROM) return 'heavy';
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
 * The section of an owner-edited game (#456), from the sheet, first match:
 *
 *   1. at most 2 players: Two-Player
 *   2. Cooperative
 *   3. Party, Family, Word, Social, Bluffing, Physical or 8+: Party & Card
 *   4. Strategy, 120+ minutes: Heavy Strategy
 *   5. else Strategy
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
 * The collection group for a moved or edited game, first match:
 *
 *   1. Cooperative
 *   2. Word: Word & Clue
 *   3. Deduction, Bluffing, Social: Social Deduction
 *   4. Party, Family, Physical, Creative, Team: Party & Active
 *   5. else Strategy
 */
export function inferGroup({ kw }: Pick<EditedFacts, 'kw'>): CollectionGroup {
  const has = (...ids: string[]) => ids.some((id) => kw.includes(id));
  if (has('cooperative')) return 'coop';
  if (has('word')) return 'word';
  if (has('deduction', 'bluffing', 'social')) return 'social';
  if (has('party', 'family', 'active', 'creative', 'team')) return 'party';
  return 'strat';
}
