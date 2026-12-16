// A category game's win rule, for the category pad (components/CategoryPad.tsx):
// a player wins by holding a card from every category. The categories and the
// players allowed are CATEGORY_GAMES' in data/scoreCalculators.ts, or a stored
// card's (data/gameCards.ts).
import type { CategoryGameRules } from '../data/scoreCalculators';

/** Who has won and whether the game is over. */
export interface CategoryStanding {
  /** Whoever holds a card from every category: more than one only if the table kept playing. */
  winners: number[];
  over: boolean;
}

/** Where a game stands: `won[i][c]` is whether player i holds a card from category c. */
export function categoryStanding(won: readonly (readonly boolean[])[]): CategoryStanding {
  const winners = won.flatMap((cats, i) => (cats.every(Boolean) ? [i] : []));
  return { winners, over: winners.length > 0 };
}

/** How many categories a player has a card from. */
export const categoriesWon = (cats: readonly boolean[]): number => cats.filter(Boolean).length;

/** Whether a saved table is what the pad could have written: a player's row of one flag a category. */
export function isCategoryTable(
  { minPlayers, maxPlayers, categories }: Pick<CategoryGameRules, 'minPlayers' | 'maxPlayers' | 'categories'>,
  v: unknown,
): v is boolean[][] {
  if (!Array.isArray(v) || v.length < minPlayers || v.length > maxPlayers) return false;
  const rows: unknown[] = v;
  return rows.every(
    (row) =>
      Array.isArray(row) && row.length === categories.length && row.every((c: unknown) => typeof c === 'boolean'),
  );
}
