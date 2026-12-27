/**
 * The one score pad's descriptions: what each game's players enter and how it adds up. Games with a
 * stored score sheet card are converted to one (`specFromSheet`), and the rest are written here.
 * EndPad draws them; utils/pad.ts adds them up. A stored scoreboard card goes to the round pad with
 * what its game asks beyond it (`specFromScoreboard`). Scoring Rules still come from the approved
 * cards.
 */

/** The tints an icon can take: theme colours (PadIcon.tsx draws them). */
export type PadTint = 'blue' | 'green' | 'gold' | 'red' | 'orange' | 'purple' | 'gray';

/** The drawn icons a row can take (ScoreIcons.tsx draws every one). */
export type PadGlyph =
  | 'military'
  | 'treasury'
  | 'wonder'
  | 'civilian'
  | 'commercial'
  | 'guilds'
  | 'science'
  | 'tile'
  | 'rows'
  | 'columns'
  | 'colors'
  | 'gem'
  | 'mask'
  | 'cards'
  | 'battle'
  | 'bruise'
  | 'food'
  | 'star'
  | 'skull'
  | 'person'
  | 'coin'
  | 'road';

/** A square of the game's cover: left and top edges and side, as fractions of the cover's side. */
type Crop = readonly [x: number, y: number, side: number];

/** The pictures a row can show (components/scorePictures.ts has their files). */
export type PictureName =
  | 'plus1'
  | 'plus3'
  | 'minus1'
  | 'no-stick'
  | 'card-stack'
  | 'squeaker'
  | 'carol-bear'
  | 'route'
  | 'ticket-made'
  | 'ticket-missed'
  | 'longest-path'
  | 'station'
  | 'estate'
  | 'duchy'
  | 'province'
  | 'curse'
  | 'gardens'
  | 'duke'
  | 'harem'
  | 'mill'
  | 'nobles';

export interface PadIcon {
  glyph: PadGlyph;
  tint: PadTint;
  /** Drawn in the glyph's place. */
  picture?: PictureName;
  /** Drawn in the glyph's place while the cover is the one this was cut from (`PadSpec.cover`). */
  crop?: Crop;
}

export interface PadField {
  id: string;
  label: string;
  /** A line under the label. */
  note?: string;
  /** `number`: typed. `count`: stepped with minus and plus. `holder`: one player at a time holds it. */
  input: 'number' | 'count' | 'holder';
  /** `each` points for every `per` (1) entered or held; without it the number entered is the points. */
  points?: { each: number; per?: number };
  /** The most a `count` steps to. */
  max?: number;
  icon?: PadIcon;
}

export interface PadSpec {
  /** `players` each have a sheet and are ranked; a `table` shares one score. */
  sides: 'players' | 'table';
  best: 'high' | 'low';
  fields: readonly PadField[];
  /** Field ids that break a tie on the total, in order. */
  ties?: readonly string[];
  /** The hash in the cover's file name that the fields' crops were cut from. */
  cover?: string;
}

/** A pad written here, with what a stored card's setup would otherwise say. */
export interface CodedPadSpec extends PadSpec {
  /** The game's name, for a header with no games answer. */
  name: string;
  seats: { min: number; max: number };
}

const count = (id: string, label: string, each: number, icon: PadIcon, max?: number): PadField => ({
  id,
  label,
  input: 'count',
  points: { each },
  ...(max === undefined ? {} : { max }),
  icon,
});

const typed = (id: string, label: string, icon: PadIcon, note?: string): PadField => ({
  id,
  label,
  input: 'number',
  icon,
  ...(note === undefined ? {} : { note }),
});

/** A typed count that scores `each` for every `per`. */
const rated = (id: string, label: string, each: number, icon: PadIcon, per = 1): PadField => ({
  id,
  label,
  input: 'number',
  points: per === 1 ? { each } : { each, per },
  icon,
});

export const AZUL: CodedPadSpec = {
  name: 'Azul',
  seats: { min: 2, max: 4 },
  sides: 'players',
  best: 'high',
  cover: '00abbc4f3439',
  fields: [
    typed(
      'track',
      'Score track',
      { glyph: 'tile', tint: 'red', crop: [0.405, 0.005, 0.19] },
      'Points before the end bonuses',
    ),
    count('rows', 'Full rows', 2, { glyph: 'rows', tint: 'blue', crop: [0.205, 0.005, 0.19] }, 5),
    count('columns', 'Full columns', 7, { glyph: 'columns', tint: 'blue', crop: [0.205, 0.805, 0.19] }, 5),
    count('colors', 'Full colors', 10, { glyph: 'colors', tint: 'orange', crop: [0.005, 0.005, 0.19] }, 5),
  ],
  // Azul breaks a tie on complete rows.
  ties: ['rows'],
};

export const ARKHAM: CodedPadSpec = {
  name: 'Arkham Horror: Remastered',
  seats: { min: 1, max: 8 },
  sides: 'table',
  best: 'high',
  cover: 'ce93612f35d5',
  fields: [
    typed('doom', 'Doom value', { glyph: 'skull', tint: 'green', crop: [0.36, 0.27, 0.26] }, "Ancient One's highest"),
    rated('terror', 'Terror value', -1, { glyph: 'skull', tint: 'red', crop: [0.72, 0.1, 0.2] }),
    rated('gates', 'Unspent gate trophies', 1, { glyph: 'star', tint: 'purple', crop: [0.4, 0.52, 0.18] }),
    rated('monsters', 'Unspent monster trophies', 1, { glyph: 'skull', tint: 'gray', crop: [0.68, 0.64, 0.24] }, 3),
    rated('survivors', 'Surviving investigators', 1, { glyph: 'person', tint: 'blue', crop: [0.17, 0.45, 0.2] }),
    rated('replaced', 'Replaced investigators', -1, { glyph: 'person', tint: 'red', crop: [0.4, 0.55, 0.16] }),
    rated('loans', 'Unpaid Bank Loans', -1, { glyph: 'coin', tint: 'gold' }),
    rated('signs', 'Elder Sign unique items used', -1, { glyph: 'star', tint: 'gold' }),
  ],
};

export const DUEL: CodedPadSpec = {
  name: '7 Wonders Duel',
  seats: { min: 2, max: 2 },
  sides: 'players',
  best: 'high',
  cover: '673eb7905a7b',
  fields: [
    typed('military', 'Military', { glyph: 'military', tint: 'red', crop: [0.22, 0.54, 0.18] }, '0, 2, 5 or 10'),
    typed('civilian', 'Civilian (Blue)', { glyph: 'civilian', tint: 'blue' }),
    typed('science', 'Science (Green)', { glyph: 'science', tint: 'green' }),
    typed('commercial', 'Commercial (Yellow)', { glyph: 'commercial', tint: 'gold' }),
    typed('guilds', 'Guilds (Purple)', { glyph: 'guilds', tint: 'purple' }),
    typed('wonders', 'Wonders', { glyph: 'wonder', tint: 'orange', crop: [0.7, 0.21, 0.24] }),
    typed('progress', 'Progress tokens', { glyph: 'science', tint: 'gray' }),
    rated('coins', 'Coins', 1, { glyph: 'treasury', tint: 'gold' }, 3),
  ],
  // Blue points break a tie.
  ties: ['civilian'],
};

export const TACO_VS_BURRITO: CodedPadSpec = {
  name: 'Taco vs Burrito',
  seats: { min: 2, max: 4 },
  sides: 'players',
  best: 'high',
  cover: '276fa2e63c83',
  fields: [
    typed(
      'meal',
      'Meal points',
      { glyph: 'food', tint: 'orange', crop: [0.13, 0.68, 0.26] },
      'After Hot Sauce Boss and Tummy Aches',
    ),
  ],
};

/** The little model a live pad's piece is drawn as. */
export type PieceShape = 'house' | 'city' | 'card' | 'tower' | 'shield' | 'scroll';

/** What a player builds or gains on a live pad, stepped up and back as the board changes. */
export interface LivePiece {
  id: string;
  /** Its name in a count: "3 cities". */
  one: string;
  many: string;
  /** Its button: "Make a city". */
  label: string;
  /** What one is worth, under the button's name. */
  note: string;
  points: number;
  /** The most one player has. */
  max: number;
  /** What each player starts the game with. */
  start: number;
  /** A piece this one takes the place of: a city takes back a settlement. */
  from?: string;
  /** A piece each of this one stands on: a metropolis needs a city of its own. */
  on?: string;
  /** The most all the players have between them (a deck's cards). */
  shared?: number;
  /** Why no more can be had once they are all on the table: "All 5 are out". */
  gone: string;
  /** What adding one and taking one back read as after a player's name, for Undo. */
  added: string;
  removed: string;
  shape: PieceShape;
}

/** Points that one player at a time holds, taken from whoever had them (Longest Road). */
export interface LiveAward {
  id: string;
  label: string;
  /** Its badge on the player's row. */
  short: string;
  /** What it takes to claim it. */
  note: string;
  points: number;
  icon: PadGlyph;
}

/** A pad kept up to date as the game is played, won at `target` points (LivePad). */
export interface LiveSpec {
  name: string;
  seats: { min: number; max: number };
  target: number;
  /** Setup's line: how many play and what they start with. */
  intro: string;
  pieces: readonly LivePiece[];
  awards: readonly LiveAward[];
}

const settlements = (start: number): LivePiece => ({
  id: 'settlements',
  one: 'settlement',
  many: 'settlements',
  label: 'Settlement',
  note: '1 point',
  points: 1,
  max: 5,
  start,
  gone: 'All 5 are out',
  added: 'built a settlement',
  removed: 'took back a settlement',
  shape: 'house',
});

const cities = (start: number): LivePiece => ({
  id: 'cities',
  one: 'city',
  many: 'cities',
  label: 'Make a city',
  note: 'Upgrade: 1 to 2',
  points: 2,
  max: 4,
  start,
  from: 'settlements',
  gone: 'All 4 are out',
  added: 'upgraded to a city',
  removed: 'turned a city back',
  shape: 'city',
});

const longestRoad: LiveAward = {
  id: 'road',
  label: 'Longest Road',
  short: 'Road',
  note: '5+ roads',
  points: 2,
  icon: 'road',
};

export const CATAN: LiveSpec = {
  name: 'Catan',
  seats: { min: 3, max: 4 },
  target: 10,
  intro: 'Three or four players. Everyone starts with two settlements, so two points.',
  pieces: [
    settlements(2),
    cities(0),
    {
      id: 'cards',
      one: 'card',
      many: 'cards',
      label: 'Victory card',
      note: 'Once it is shown',
      points: 1,
      max: 5,
      shared: 5,
      start: 0,
      gone: 'All 5 are shown',
      added: 'showed a victory card',
      removed: 'took back a victory card',
      shape: 'card',
    },
  ],
  awards: [
    longestRoad,
    { id: 'army', label: 'Largest Army', short: 'Army', note: '3+ knights', points: 2, icon: 'military' },
  ],
};

export const CATAN_5_6: LiveSpec = {
  ...CATAN,
  seats: { min: 5, max: 6 },
  intro: 'Five or six players. Everyone starts with two settlements, so two points.',
};

export const CATAN_CITIES_AND_KNIGHTS: LiveSpec = {
  name: 'Catan: Cities & Knights',
  seats: { min: 3, max: 4 },
  target: 13,
  intro: 'Three or four players. Everyone starts with a settlement and a city, so three points.',
  pieces: [
    settlements(1),
    cities(1),
    {
      id: 'metropolises',
      one: 'metropolis',
      many: 'metropolises',
      label: 'Metropolis',
      note: '2 more on a city',
      points: 2,
      max: 3,
      shared: 3,
      on: 'cities',
      start: 0,
      gone: 'All 3 are out',
      added: 'built a metropolis',
      removed: 'lost a metropolis',
      shape: 'tower',
    },
    {
      id: 'defender',
      one: 'Defender card',
      many: 'Defender cards',
      label: 'Defender',
      note: '1 point',
      points: 1,
      max: 6,
      shared: 6,
      start: 0,
      gone: 'All 6 are out',
      added: 'was named Defender',
      removed: 'gave back a Defender card',
      shape: 'shield',
    },
    {
      id: 'progress',
      one: 'progress point',
      many: 'progress points',
      label: 'Progress point',
      note: 'Printer or Constitution',
      points: 1,
      max: 2,
      shared: 2,
      start: 0,
      gone: 'Both are shown',
      added: 'showed a progress point',
      removed: 'took back a progress point',
      shape: 'scroll',
    },
  ],
  awards: [
    longestRoad,
    { id: 'merchant', label: 'Merchant', short: 'Merchant', note: 'While held', points: 1, icon: 'coin' },
  ],
};

/** The pictures of the team games' turn rows, by each row's label. */
export const TEAM_PICTURES: Readonly<Record<string, Readonly<Record<string, PictureName>>>> = {
  taboo: { Guessed: 'card-stack', 'Squeaked or skipped': 'squeaker' },
  'poetry-for-neanderthals': {
    '1-point word': 'plus1',
    '3-point phrase': 'plus3',
    'Skipped card': 'minus1',
    'Broken rule': 'no-stick',
  },
  'caroling-charades': { 'Carols guessed': 'carol-bear' },
};

/** The icons of the stored sheet cards whose games have them, by each row's label. */
const SHEET_ICONS: Readonly<Record<string, { cover?: string; icons: Readonly<Record<string, PadIcon>> }>> = {
  suspicion: {
    cover: '6be63ef29855',
    icons: {
      'Complete gem sets': { glyph: 'gem', tint: 'orange', crop: [0.44, 0.83, 0.13] },
      'Remaining single gems': { glyph: 'gem', tint: 'red', crop: [0.13, 0.49, 0.12] },
      'Identities guessed correctly': { glyph: 'mask', tint: 'gray', crop: [0.02, 0.33, 0.2] },
    },
  },
  'throw-throw-burrito': {
    cover: '594bd5712185',
    icons: {
      'Normal card sets': { glyph: 'cards', tint: 'blue', crop: [0.47, 0.42, 0.18] },
      'Battle card sets': { glyph: 'battle', tint: 'orange', crop: [0.14, 0.41, 0.24] },
      'Burrito Bruises': { glyph: 'bruise', tint: 'purple' },
    },
  },
  'card-deck.go-fish': { icons: { Books: { glyph: 'cards', tint: 'blue' } } },
};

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
  const own = SHEET_ICONS[key];
  return {
    sides: 'players',
    best: card.direction,
    ...(own?.cover === undefined ? {} : { cover: own.cover }),
    fields: card.categories.map((c) => {
      const icon = own?.icons[c.label];
      const points = c.rate ? { each: c.rate.points, per: c.rate.count } : c.held === null ? null : { each: c.held };
      return {
        id: c.id,
        label: c.label,
        input: c.held === null ? 'number' : 'holder',
        ...(points ? { points } : {}),
        ...(icon ? { icon } : {}),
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
