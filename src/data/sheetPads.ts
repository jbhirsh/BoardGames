/**
 * What the pads of stored cards add to them (pads.ts has the written ones). That is their rows'
 * pictures, a sheet card as a pad, and extra rounds a game asks of its card.
 */
import { TRACK_NOTE, type PadSpec } from './pads';

/** The pictures of the team games' turn rows, by each row's label. */
export const TEAM_PICTURES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  taboo: { Guessed: 'card-stack', 'Squeaked or skipped': 'squeaker' },
  'poetry-for-neanderthals': {
    '1-point word': 'plus1',
    '3-point phrase': 'plus3',
    'Skipped card': 'minus1',
    'Broken rule': 'no-stick',
  },
  'caroling-charades': { 'Carols guessed': 'carol-bear' },
};

/** The pictures of the stored sheet cards' rows, by each row's label. */
export const SHEET_PICTURES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  cascadia: {
    Bear: 'ca-bear',
    Elk: 'ca-elk',
    Salmon: 'ca-salmon',
    Hawk: 'ca-hawk',
    Fox: 'ca-fox',
    'Largest mountain corridor (tiles)': 'ca-mountain',
    'Largest forest corridor (tiles)': 'ca-forest',
    'Largest prairie corridor (tiles)': 'ca-prairie',
    'Largest wetland corridor (tiles)': 'ca-wetland',
    'Largest river corridor (tiles)': 'ca-river',
    'Habitat majority bonus points': 'ca-bonus',
    'Unused Nature Tokens': 'ca-token',
  },
  harmonies: {
    Trees: 'ha-tree',
    Mountains: 'ha-mountain',
    Fields: 'ha-field',
    'Buildings with 3+ colors around': 'ha-building',
    'Water: river (A) or islands (B)': 'ha-water',
    'Animal cards': 'ha-animal',
    "Nature's Spirit card": 'ha-spirit',
  },
  suspicion: {
    'Complete gem sets': 'su-set',
    'Remaining single gems': 'su-gem',
    'Identities guessed correctly': 'su-guess',
  },
  'throw-throw-burrito': {
    'Normal card sets': 'tb-normal',
    'Battle card sets': 'tb-battle',
    'Burrito Bruises': 'tb-bruise',
  },
  akropolis: {
    'Houses (value × stars)': 'ak-house',
    'Markets (value × stars)': 'ak-market',
    'Barracks (value × stars)': 'ak-barracks',
    'Temples (value × stars)': 'ak-temple',
    'Gardens (value × stars)': 'ak-garden',
    'Stones left': 'ak-stone',
  },
  'ark-nova': {
    'Appeal after final scoring': 'an-appeal',
    'Target Number (lowest appeal in area)': 'an-target',
  },
  container: {
    'Cash in hand before final scoring': 'co-cash',
    'Island containers value (after discard)': 'co-island',
    'Containers on ship and in holding area': 'co-ship',
    'Containers in harbor district': 'co-harbor',
    'Outstanding loans': 'co-loan',
  },
  'clank-catacombs': {
    'Artifact value': 'cl-artifact',
    Gold: 'cl-gold',
    'Mastery token': 'cl-mastery',
    'Other tokens': 'cl-idol',
    'Cards in deck, hand and discard': 'cl-cards',
  },
  'dominion-seaside': {
    Estates: 'estate',
    Duchies: 'duchy',
    Provinces: 'province',
    Islands: 'do-island',
    Curses: 'curse',
  },
  'dominion-prosperity': {
    Estates: 'estate',
    Duchies: 'duchy',
    Provinces: 'province',
    Colonies: 'do-colony',
    'VP tokens (total points)': 'do-token',
    Curses: 'curse',
  },
  everdell: {
    'Card base points': 'ev-card',
    'Point tokens': 'ev-token',
    'Purple Prosperity bonuses': 'ev-prosperity',
    'Journey points': 'ev-journey',
    'Event points': 'ev-event',
  },
  'forest-shuffle': {
    Trees: 'fs-tree',
    'Top and bottom dwellers': 'fs-topbottom',
    'Left and right dwellers': 'fs-leftright',
    'Cards in your cave': 'fs-cave',
  },
  seti: {
    'Points on the scoring track': 'se-track',
    'End-of-game scoring cards': 'se-cards',
    'Gold scoring tiles': 'se-gold',
    'Alien species scoring': 'se-alien',
    'Uncompleted objectives (solo rival)': 'se-objective',
  },
  'survive-the-island': {
    'Rescued treasure': 'sv-treasure',
  },
  'terraforming-mars': {
    'Terraform rating (TR)': 'tm-rating',
    'Awards, 1st place': 'tm-first',
    'Awards, 2nd place': 'tm-second',
    'Milestones claimed': 'tm-milestone',
    'Your greenery tiles': 'tm-greenery',
    'Greeneries next to your cities': 'tm-city',
    'Card VPs': 'tm-card',
  },
  'the-castles-of-burgundy': {
    'Victory point track (with 100 / 200 tile)': 'cb-track',
    'Unsold goods tiles': 'cb-goods',
    'Silverlings left': 'cb-silver',
    'Worker tiles left': 'cb-worker',
    'Yellow tile end-game points': 'cb-yellow',
  },
  wingspan: {
    'Bird cards': 'wi-bird',
    'Bonus cards': 'wi-bonus',
    'End-of-round goals': 'wi-goal',
    'Eggs on bird cards': 'wi-eggs',
    'Food cached on bird cards': 'wi-food',
    'Cards tucked under bird cards': 'wi-tucked',
  },
  wyrmspan: {
    'Dragon Guild markers': 'wy-guild',
    'Printed VP on visible dragons': 'wy-dragon',
    'End game abilities on visible dragons': 'wy-ability',
    Eggs: 'wy-egg',
    'Cached resources': 'wy-cached',
    'Tucked cards': 'wy-tucked',
    'Public objectives': 'wy-objective',
    'Remaining coins': 'wy-coin',
    'Leftover resources and cards': 'wy-leftover',
  },
  'card-deck.go-fish': {
    Books: 'gf-book',
  },
};

/** A stored sheet's rows in a word or two, by label. The full label stays over the keys. */
const SHEET_SHORTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  cascadia: {
    'Largest mountain corridor (tiles)': 'Mountain',
    'Largest forest corridor (tiles)': 'Forest',
    'Largest prairie corridor (tiles)': 'Prairie',
    'Largest wetland corridor (tiles)': 'Wetland',
    'Largest river corridor (tiles)': 'River',
    'Habitat majority bonus points': 'Bonuses',
    'Unused Nature Tokens': 'Tokens',
  },
  harmonies: {
    'Buildings with 3+ colors around': 'Buildings',
    'Water: river (A) or islands (B)': 'Water',
    'Animal cards': 'Animals',
    "Nature's Spirit card": 'Spirit',
  },
  suspicion: {
    'Complete gem sets': 'Gem sets',
    'Remaining single gems': 'Single gems',
    'Identities guessed correctly': 'Guesses',
  },
  'throw-throw-burrito': {
    'Normal card sets': 'Normal sets',
    'Battle card sets': 'Battle sets',
    'Burrito Bruises': 'Bruises',
  },
  akropolis: {
    'Houses (value × stars)': 'Houses',
    'Markets (value × stars)': 'Markets',
    'Barracks (value × stars)': 'Barracks',
    'Temples (value × stars)': 'Temples',
    'Gardens (value × stars)': 'Gardens',
    'Stones left': 'Stones',
  },
  'ark-nova': {
    'Appeal after final scoring': 'Appeal',
    'Target Number (lowest appeal in area)': 'Target',
  },
  container: {
    'Cash in hand before final scoring': 'Cash',
    'Island containers value (after discard)': 'Island',
    'Containers on ship and in holding area': 'Ship',
    'Containers in harbor district': 'Harbor',
    'Outstanding loans': 'Loans',
  },
  'clank-catacombs': {
    'Artifact value': 'Artifact',
    'Mastery token': 'Mastery',
    'Other tokens': 'Tokens',
    'Cards in deck, hand and discard': 'Cards',
  },
  'dominion-prosperity': {
    'VP tokens (total points)': 'VP tokens',
  },
  everdell: {
    'Card base points': 'Cards',
    'Point tokens': 'Tokens',
    'Purple Prosperity bonuses': 'Prosperity',
    'Journey points': 'Journeys',
    'Event points': 'Events',
  },
  'forest-shuffle': {
    'Top and bottom dwellers': 'Top and bottom',
    'Left and right dwellers': 'Left and right',
    'Cards in your cave': 'Cave',
  },
  seti: {
    'Points on the scoring track': 'Track',
    'End-of-game scoring cards': 'Cards',
    'Gold scoring tiles': 'Gold tiles',
    'Alien species scoring': 'Aliens',
    'Uncompleted objectives (solo rival)': 'Objectives',
  },
  'survive-the-island': {
    'Rescued treasure': 'Treasure',
  },
  'terraforming-mars': {
    'Terraform rating (TR)': 'Rating',
    'Awards, 1st place': '1st place',
    'Awards, 2nd place': '2nd place',
    'Milestones claimed': 'Milestones',
    'Your greenery tiles': 'Greenery',
    'Greeneries next to your cities': 'Cities',
    'Card VPs': 'Cards',
  },
  'the-castles-of-burgundy': {
    'Victory point track (with 100 / 200 tile)': 'Track',
    'Unsold goods tiles': 'Goods',
    'Silverlings left': 'Silverlings',
    'Worker tiles left': 'Workers',
    'Yellow tile end-game points': 'Yellow tiles',
  },
  wingspan: {
    'Bird cards': 'Birds',
    'End-of-round goals': 'Round goals',
    'Eggs on bird cards': 'Eggs',
    'Food cached on bird cards': 'Food',
    'Cards tucked under bird cards': 'Tucked',
  },
  wyrmspan: {
    'Dragon Guild markers': 'Guild',
    'Printed VP on visible dragons': 'Dragons',
    'End game abilities on visible dragons': 'Abilities',
    'Cached resources': 'Cached',
    'Tucked cards': 'Tucked',
    'Public objectives': 'Objectives',
    'Remaining coins': 'Coins',
    'Leftover resources and cards': 'Leftovers',
  },
};

/** The Scoring Rules lines about a stored sheet's row, by its label, where its own words don't find them (utils/rowRules.ts). */
const SHEET_RULES: Readonly<Record<string, Readonly<Record<string, RegExp>>>> = {
  suspicion: {
    'Complete gem sets': /complete set of/,
    'Remaining single gems': /single gem/,
    'Identities guessed correctly': /correctly identify/,
  },
  'ark-nova': {
    'Appeal after final scoring': /^Victory Points are your|gain conservation points or appeal/,
    'Target Number (lowest appeal in area)': /Target Number|lowest appeal value/,
  },
  cascadia: {
    ...Object.fromEntries(
      ['mountain', 'forest', 'prairie', 'wetland', 'river'].map((h) => [
        `Largest ${h} corridor (tiles)`,
        /score each habitat type|same habitat corridor/,
      ]),
    ),
    'Habitat majority bonus points': /largest corridor|with a group size/,
  },
  container: {
    'Cash in hand before final scoring': /^Cash you/,
    'Island containers value (after discard)': /Container Island|two-value|card sets/,
  },
  'clank-catacombs': {
    'Artifact value': /value of your Artifact/,
    'Mastery token': /takes a Mastery token/,
    'Cards in deck, hand and discard': /score the cards in your deck|Haunted Prisoner/,
    'Other tokens': /Monkey Idol is|Crown is|Chalice|Backpack|Dragon Egg/,
  },
  everdell: {
    'Point tokens': /points of your point tokens/,
    'Card base points': /base point value/,
    'Purple Prosperity bonuses': /^Purple Prosperity/,
  },
  'forest-shuffle': {
    Trees: /^\**Trees\b|^Each (Linden|Beech scores|Oak)|^Horse/,
    'Top and bottom dwellers': /visible/,
    'Left and right dwellers': /visible/,
  },
  harmonies: { 'Water: river (A) or islands (B)': /water:|River length/ },
  seti: {
    'Points on the scoring track': /immediately scores|, immediately|gives 5 points|gives that moon/,
    'Gold scoring tiles': /gold milestone|each gold scoring tile/,
  },
  'terraforming-mars': {
    'Awards, 1st place': /funded award|Awards:|tied for 1st/,
    'Awards, 2nd place': /[Ss]econd place|Awards:|2nd place/,
    'Your greenery tiles': /your greenery tiles/,
    'Greeneries next to your cities': /your city tiles/,
  },
  'the-castles-of-burgundy': {
    'Victory point track (with 100 / 200 tile)': /immediately scores? |phase bonus|Selling goods/,
    'Unsold goods tiles': /each unsold goods/,
    'Yellow tile end-game points': /yellow.* end of the game|point-bearing/,
  },
  wyrmspan: { 'Tucked cards': /^Each tucked/ },
};

/** What a stored sheet's points are called, where its rules mostly count something else. */
const SHEET_UNITS: Readonly<Record<string, string>> = { 'ark-nova': 'VP', 'card-deck.go-fish': 'books' };

/** What a stored score sheet card says of its rows (data/gameCards.ts, which imports this way round). */
interface SheetCardRows {
  direction: 'high' | 'low';
  categories: readonly {
    id: string;
    label: string;
    rate: { count: number; points: number } | null;
    held: number | null;
  }[];
}

/** A stored score sheet card as a pad: its rows, rates and held boxes, with the game's icons. */
export function specFromSheet(card: SheetCardRows, key: string): PadSpec {
  return {
    sides: 'players',
    best: card.direction,
    ...(SHEET_UNITS[key] && { unit: SHEET_UNITS[key] }),
    fields: card.categories.map((c) => {
      const picture = SHEET_PICTURES[key]?.[c.label];
      const short = SHEET_SHORTS[key]?.[c.label];
      const rule = SHEET_RULES[key]?.[c.label];
      const points = c.rate ? { each: c.rate.points, per: c.rate.count } : c.held === null ? null : { each: c.held };
      return {
        id: c.id,
        label: c.label,
        input: c.held === null ? 'number' : 'holder',
        ...(points ? { points } : {}),
        ...(/\btrack\b/i.test(c.label) ? { track: true as const, note: TRACK_NOTE } : {}),
        ...(picture ? { icon: { picture } } : {}),
        ...(short ? { short } : {}),
        ...(rule ? { rule } : {}),
      };
    }),
  };
}

/** A player to name for a round, in a game where rounds are won rather than counted. */
export interface RoundPick {
  id: string;
  /** The question its players answer: "Who won the round?" */
  label: string;
  /** What being named is worth. Each of a game's picks is worth a different number. */
  points: number;
  /** Asked only with this many players or more (dnup has no second place for two). */
  from?: number;
}

/** What a game's rounds ask for beyond what its stored card says. */
interface RoundExtras {
  /** A round is entered by naming its players, in place of typing every score. */
  picks?: readonly RoundPick[];
  /** A round asks who went out, and that player scores what the others are left holding. */
  wentOut?: boolean;
}

/**
 * The games whose stored scoreboard card asks for more typing than the game needs, by card key.
 * The card still says how the game ends and who wins.
 */
const ROUND_PADS: Readonly<Record<string, RoundExtras>> = {
  'cards-against-humanity': {
    picks: [{ id: 'won', label: 'Who won the black card?', points: 1 }],
    wentOut: false,
  },
  'for-the-girls': { picks: [{ id: 'won', label: 'Who won the round?', points: 1 }], wentOut: false },
  dnup: {
    picks: [
      { id: 'first', label: 'Who went out first?', points: 2 },
      { id: 'second', label: 'Who went out second?', points: 1, from: 3 },
    ],
    wentOut: false,
  },
  'card-deck.crazy-eights': { wentOut: true },
};

/** The card a game, or the game inside it, is known by: its saved score and its round's extras. */
export const cardKeyOf = (slug: string, part: string | undefined) => (part ? `${slug}.${part}` : slug);

/** A stored scoreboard card as a round pad's description, with what its game asks for beyond it. */
export function specFromScoreboard<Card extends object>(card: Card, key: string): Card & RoundExtras {
  return { ...card, ...ROUND_PADS[key] };
}
