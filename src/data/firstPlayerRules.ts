/**
 * What a game's own rulebook says about who starts, shown above the picker
 * on that game's Pick a player page (/first/:slug, FirstPlayerPage). Filled only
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

/**
 * Games whose rulebook fixes who goes first, so nothing is left to pick and
 * their page has no Pick a player button; the rule goes on the game's setup
 * card instead (`page` is the rulebook page, as for FIRST_PLAYER_RULES).
 * A game whose book rolls, draws, lets the players choose, or fixes only the
 * team (Poetry for Neanderthals) keeps its picker.
 */
export const FIXED_FIRST_PLAYER: Record<string, FirstPlayerRule> = {
  'ticket-to-ride': { rule: 'The most experienced traveler goes first.', page: 2 },
  azul: { rule: 'The player who most recently visited Portugal goes first.', page: 2 },
  'love-letter': { rule: 'The player who most recently hand-wrote a letter goes first.', page: 3 },
  pandemic: { rule: 'The player with the highest-population city in hand goes first.', page: 3 },
  cranium: { rule: 'The team whose player has the next birthday goes first.', page: 6 },
  'for-the-girls': { rule: 'Whoever has the most Instagram followers goes first.', page: 2 },
  'cards-against-humanity': { rule: 'The person who most recently pooped is the first Card Czar.', page: 1 },
  codenames: { rule: "The key card's lights show which team starts.", page: 3 },
  'lost-cities': { rule: 'The oldest player begins.', page: 2 },
  splendor: { rule: 'The youngest player begins.', page: 3 },
  cascadia: { rule: 'The player who most recently saw one of the wildlife goes first.', page: 4 },
  akropolis: { rule: 'The Architect who most recently climbed a hill takes the Chief Architect marker.', page: 3 },
  everdell: { rule: 'The most humble player goes first.', page: 6 },
  'quacks-of-quedlinburg': { rule: 'The last person to cook something goes first.', page: 2 },
  seti: { rule: 'The player who last saw a UFO goes first.', page: 6 },
  lovestruck: { rule: 'The player who most recently watched reality TV is the Main Character.', page: 5 },
  'skull-and-roses': { rule: 'Whoever most recently gave someone flowers (or a skull) goes first.', page: 3 },
  container: { rule: 'The player who last captained a seagoing vessel goes first.', page: 3 },
  'cat-in-the-box-deluxe-edition': { rule: 'The player who most recently encountered a cat goes first.', page: 3 },
  'donner-dinner-party': { rule: 'The player with the oldest Settler is the first Party Leader.', page: 2 },
  'survive-the-island': { rule: 'The person who most recently returned safe from an island goes first.', page: 2 },
  'sky-team': { rule: 'The game screen shows who plays first (the Pilot begins round 1).', page: 4 },
};

/** The fixed first-player rule for a game, or undefined when it has to be picked. */
export function fixedFirstPlayer(slug: string): FirstPlayerRule | undefined {
  return Object.hasOwn(FIXED_FIRST_PLAYER, slug) ? FIXED_FIRST_PLAYER[slug] : undefined;
}

/**
 * Games whose rulebook can be played in teams or partnerships, so their Who
 * starts? page offers Team beside Individual; every other game's page offers
 * Individual only (a game is one by one unless its rulebook says teams, and
 * a hidden side such as One Night Werewolf's village or Two Rooms' rooms is
 * not a team that takes turns). Poetry for Neanderthals names its team
 * (`within`) and picks a player of it. `page` is the rulebook page that says so.
 */
export const TEAM_GAMES: Record<string, number> = {
  taboo: 2,
  'caroling-charades': 1,
  'card-deck': 1,
  decrypto: 1,
  wavelength: 2,
  'star-realms': 8,
  'zombie-burrito': 1,
  glyphics: 3,
};

/** The Card Deck's games played in partnerships (Euchre, Spades); the others there are one by one. */
const DECK_TEAM_GAMES = ['euchre', 'spades'];

/**
 * Whether a game can be played in teams, so its picker offers Team. In the
 * Card Deck that is a game inside it (`part`), only Euchre and Spades.
 */
export function teamPlay(slug: string, part?: string): boolean {
  if (!Object.hasOwn(TEAM_GAMES, slug)) return false;
  return slug === 'card-deck' ? part !== undefined && DECK_TEAM_GAMES.includes(part) : true;
}

/**
 * Card Deck games whose rulebook names who leads (the player left of the
 * dealer, or the holder of the 2 of clubs), so their setup card has no Pick
 * a player button. The other deck games' rulebooks name no starter.
 */
const DECK_FIXED_LEADER: ReadonlySet<string> = new Set(['euchre', 'spades', 'hearts']);

/** Whether a game inside the Card Deck has its leader fixed by its rulebook. */
export function deckLeaderFixed(sub: string): boolean {
  return DECK_FIXED_LEADER.has(sub);
}
