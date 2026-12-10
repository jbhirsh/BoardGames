/**
 * A wishlist game's one-line description, ending "Needs <base game>." when it
 * is an expansion, and ", which you already own" once the base game is ours.
 */
export function withNeeds(desc: string, expands: string | undefined, owned: boolean): string {
  return expands ? `${desc} Needs ${expands}${owned ? ', which you already own' : ''}.` : desc;
}

/** The base game a wishlist entry needs: none for a version, which plays on its own. */
export const needsBase = (item: { expands?: string; expandsKind?: 'version' }): string | undefined =>
  item.expandsKind === 'version' ? undefined : item.expands;
