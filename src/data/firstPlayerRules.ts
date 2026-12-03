/**
 * What a game's own rulebook says about who starts, shown above the picker
 * on that game's Who starts? page (/first/:slug, FirstPlayerPage). Filled only
 * from the rulebook's text, with its page; a game whose book says nothing has
 * no entry. An entry needs no timer. Read but not listed, for now:
 * Codenames (the key card's lights show the starting team, page 3),
 * Cranium (the team whose player's birthday is next, page 6) and Taboo
 * (the teams decide, page 2).
 */
export interface FirstPlayerRule {
  /** The rule, in the rulebook's own sense. */
  rule: string;
  /** The page it is on, for whoever checks it. */
  page: number;
  /**
   * Set when the book names the team that starts and leaves only a player of
   * it to pick: the picker then picks among that team's players, not teams.
   */
  within?: string;
}

export const FIRST_PLAYER_RULES: Record<string, FirstPlayerRule> = {
  'poetry-for-neanderthals': {
    rule: 'Team Glad goes first and picks a player to be the first Poet.',
    page: 1,
    within: 'Team Glad',
  },
};

/** The rule for a game, or undefined when its rulebook gives none. */
export function firstPlayerRule(slug: string): FirstPlayerRule | undefined {
  return Object.hasOwn(FIRST_PLAYER_RULES, slug) ? FIRST_PLAYER_RULES[slug] : undefined;
}
