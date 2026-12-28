/**
 * The one score sheet's descriptions: what each game's players enter and how it adds up. Games with a
 * stored score sheet card are converted to one (`specFromSheet`), and the rest are written here.
 * EndPad and TablePad draw them (ScoreTable); utils/pad.ts adds them up. A stored scoreboard card goes to the round pad with
 * what its game asks beyond it (`specFromScoreboard`). Scoring Rules still come from the approved
 * cards.
 */

/** The tints an icon can take: theme colours (PadIcon.tsx draws them). */
export type PadTint = 'blue' | 'green' | 'gold' | 'red' | 'orange' | 'purple' | 'gray';

/** The drawn icons a row can take (ScoreIcons.tsx draws every one). */
type PadGlyph =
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
  | 'road'
  | 'tablets'
  | 'compasses'
  | 'gears';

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
  | 'ticket-made'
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
  | 'nobles'
  | 'military'
  | 'treasury'
  | 'wonder'
  | 'civilian'
  | 'commerce'
  | 'guild'
  | 'tablet'
  | 'compass'
  | 'gear'
  | 'science-set'
  | 'progress';

export interface PadIcon {
  glyph: PadGlyph;
  tint: PadTint;
  /** Drawn in the glyph's place. */
  picture?: PictureName;
  /** Drawn in the glyph's place while the cover is the one this was cut from (`PadSpec.cover`). */
  crop?: Crop;
}

/**
 * How a row's square is filled in. `tick`: any players may have it. `holder`: one player at a time.
 * `tickets`: points added and taken off, one by one. `set`: worked out from other rows.
 */
type PadInput = 'number' | 'count' | 'tick' | 'holder' | 'tickets' | 'set';

/** What a row's number is worth; without one the number entered is the points. */
interface PadPoints {
  /** Points for every `per` (1) entered or held. */
  each: number;
  per?: number;
  /** Every one entered is worth `each` for every `per` in this other row: a Duke's Duchies. */
  of?: string;
  /** The number is worth itself times itself: 7 Wonders' science. */
  squared?: true;
}

/** Over the keys of a row read off the board's own track, and first in what its name opens. */
const TRACK_NOTE = 'Where your marker ended, before the end bonuses';

/** What the table picks that changes a pad: the map played, or the Kingdom's scoring cards. */
export type PadOptions = ReadonlySet<string>;

export interface PadField {
  id: string;
  /** Its full name, over the keys. */
  label: string;
  /** Its name on the sheet, a word or two, when the label is longer. */
  short?: string;
  /** The Scoring Rules lines about it, for a row whose name they don't use. */
  rule?: RegExp;
  /** A line over the keys, while nothing is entered. */
  note?: string;
  input: PadInput;
  points?: PadPoints;
  /** The rows a `set` is made from, one of each. */
  set?: readonly string[];
  /** The most it takes. */
  max?: number;
  /** A running total read off the board once the last round is scored. Its rules say what moved it. */
  track?: true;
  /** What a new player starts with. */
  start?: string;
  /** Whether it can be typed below zero. */
  negative?: true;
  /** Shows what was counted, not points: a deck's size, which only another row uses. */
  counted?: true;
  icon?: PadIcon;
  /** A route's length, drawn as its train cars in the icon's place. */
  cars?: number;
  /** On the sheet only with this option on (PadOptions). */
  when?: string;
}

/** A tie-break: a row, compared by its points, or by what `by` says. */
export interface PadTie {
  id: string;
  /** `entered`: the number typed. `made`: how many tickets were made. */
  by?: 'entered' | 'made';
  /** As a tie's note reads it: "broken on tickets completed". */
  label?: string;
  /** Its value in the note, for a card held or not: "has it". */
  held?: true;
}

export interface PadSpec {
  /** `players` each have a column and are ranked; a `table` shares one score. */
  sides: 'players' | 'table';
  best: 'high' | 'low';
  fields: readonly PadField[];
  /** What breaks a tie on the total, in order. */
  ties?: readonly PadTie[];
  /** The hash in the cover's file name that the fields' crops were cut from. */
  cover?: string;
  /** What the points are called: "VP", or "$", which goes before the number. Read from the rules when absent. */
  unit?: string;
}

/** A pad written here, with what a stored card's setup would otherwise say. */
export interface CodedPadSpec extends PadSpec {
  /** The game's name, for a header with no games answer. */
  name: string;
  seats: { min: number; max: number };
  /** Where the pad's options come from: `?map=europe`, or the Kingdom cards picked on setup. */
  options?: 'map' | 'kingdom';
  /** Says how each tie was settled, ending with this when nothing here settles it ("1st" is the place). */
  tied?: (place: string) => string;
}

type Extras = Partial<PadField>;

const count = (id: string, label: string, each: number, icon: PadIcon, extras?: Extras): PadField => ({
  id,
  label,
  input: 'count',
  points: { each },
  icon,
  ...extras,
});

const typed = (id: string, label: string, icon: PadIcon, extras?: Extras): PadField => ({
  id,
  label,
  input: 'number',
  icon,
  ...extras,
});

/** A typed count that scores `each` for every `per`. */
const rated = (id: string, label: string, each: number, icon: PadIcon, extras?: Extras, per = 1): PadField => ({
  id,
  label,
  input: 'number',
  points: per === 1 ? { each } : { each, per },
  icon,
  ...extras,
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
      'Score track, all rounds',
      { glyph: 'tile', tint: 'red', crop: [0.405, 0.005, 0.19] },
      {
        short: 'Rounds',
        note: TRACK_NOTE,
        track: true,
        rule: /wall tile|floor line|moved to your wall|below 0/,
      },
    ),
    count(
      'rows',
      'Full rows',
      2,
      { glyph: 'rows', tint: 'blue', crop: [0.205, 0.005, 0.19] },
      { short: 'Rows', max: 5, rule: /complete horizontal line of/ },
    ),
    count(
      'columns',
      'Full columns',
      7,
      { glyph: 'columns', tint: 'blue', crop: [0.205, 0.805, 0.19] },
      { short: 'Columns', max: 5, rule: /complete vertical line/ },
    ),
    count(
      'colors',
      'Full colors',
      10,
      { glyph: 'colors', tint: 'orange', crop: [0.005, 0.005, 0.19] },
      { short: 'Colors', max: 5, rule: /each such color/ },
    ),
  ],
  // Azul breaks a tie on complete rows.
  ties: [{ id: 'rows' }],
};

export const ARKHAM: CodedPadSpec = {
  name: 'Arkham Horror: Remastered',
  seats: { min: 1, max: 8 },
  sides: 'table',
  best: 'high',
  cover: 'ce93612f35d5',
  fields: [
    typed(
      'doom',
      'Doom value',
      { glyph: 'skull', tint: 'green', crop: [0.36, 0.27, 0.26] },
      { short: 'Doom', note: "Ancient One's highest", rule: /base score/ },
    ),
    rated(
      'terror',
      'Terror value',
      -1,
      { glyph: 'skull', tint: 'red', crop: [0.72, 0.1, 0.2] },
      { short: 'Terror', rule: /base score/ },
    ),
    rated(
      'gates',
      'Unspent gate trophies',
      1,
      { glyph: 'star', tint: 'purple', crop: [0.4, 0.52, 0.18] },
      { short: 'Gates', rule: /each unspent gate/ },
    ),
    rated(
      'monsters',
      'Unspent monster trophies',
      1,
      { glyph: 'skull', tint: 'gray', crop: [0.68, 0.64, 0.24] },
      { short: 'Monsters', rule: /every 3 unspent monster/ },
      3,
    ),
    rated(
      'survivors',
      'Surviving investigators',
      1,
      { glyph: 'person', tint: 'blue', crop: [0.17, 0.45, 0.2] },
      { short: 'Survivors' },
    ),
    rated(
      'replaced',
      'Replaced investigators',
      -1,
      { glyph: 'person', tint: 'red', crop: [0.4, 0.55, 0.16] },
      { short: 'Replaced' },
    ),
    rated('loans', 'Unpaid Bank Loans', -1, { glyph: 'coin', tint: 'gold' }, { short: 'Loans' }),
    rated('signs', 'Elder Sign unique items used', -1, { glyph: 'star', tint: 'gold' }, { short: 'Elder Signs' }),
  ],
};

/** 7 Wonders' card colors and symbols, which 7 Wonders Duel shares. */
const WONDERS_ICONS = {
  military: { glyph: 'military', tint: 'red', picture: 'military' },
  treasury: { glyph: 'treasury', tint: 'gold', picture: 'treasury' },
  wonder: { glyph: 'wonder', tint: 'orange', picture: 'wonder' },
  civilian: { glyph: 'civilian', tint: 'blue', picture: 'civilian' },
  commercial: { glyph: 'commercial', tint: 'gold', picture: 'commerce' },
  guilds: { glyph: 'guilds', tint: 'purple', picture: 'guild' },
  tablets: { glyph: 'tablets', tint: 'green', picture: 'tablet' },
  compasses: { glyph: 'compasses', tint: 'green', picture: 'compass' },
  gears: { glyph: 'gears', tint: 'green', picture: 'gear' },
  sets: { glyph: 'science', tint: 'green', picture: 'science-set' },
  progress: { glyph: 'science', tint: 'gray', picture: 'progress' },
} as const satisfies Record<string, PadIcon>;

export const DUEL: CodedPadSpec = {
  name: '7 Wonders Duel',
  seats: { min: 2, max: 2 },
  sides: 'players',
  best: 'high',
  unit: 'VP',
  fields: [
    typed('military', 'Military', WONDERS_ICONS.military, {
      note: '0, 2, 5 or 10 VP',
      rule: /military victory points/,
    }),
    typed('civilian', 'Civilian (Blue)', WONDERS_ICONS.civilian, { short: 'Civilian', rule: /blue Civilian/ }),
    typed('science', 'Science (Green)', WONDERS_ICONS.sets, { short: 'Science', rule: /green Scientific/ }),
    typed('commercial', 'Commercial (Yellow)', WONDERS_ICONS.commercial, {
      short: 'Commerce',
      rule: /yellow Commercial/,
    }),
    typed('guilds', 'Guilds (Purple)', WONDERS_ICONS.guilds, { short: 'Guilds', rule: /Guild/ }),
    typed('wonders', 'Wonders', WONDERS_ICONS.wonder, { rule: /from your Wonders/ }),
    typed('progress', 'Progress tokens', WONDERS_ICONS.progress, {
      short: 'Progress',
      rule: /from your Progress|Agriculture|Mathematics/,
    }),
    rated('coins', 'Coins', 1, WONDERS_ICONS.treasury, { rule: /set of 3 coins in your/ }, 3),
  ],
  // Blue points break a tie.
  ties: [{ id: 'civilian' }],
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
      { short: 'Meal', note: 'After Hot Sauce Boss and Tummy Aches', rule: /meal/ },
    ),
  ],
};

/** 7 Wonders' science: each symbol is worth its count squared, and each set of all three 7 more. */
const symbol = (id: 'tablets' | 'compasses' | 'gears', label: string, short = label): PadField => ({
  id,
  label,
  short,
  input: 'number',
  points: { each: 1, squared: true },
  icon: WONDERS_ICONS[id],
  rule: /symbols score their|more identical/,
});

export const SEVEN_WONDERS: CodedPadSpec = {
  name: '7 Wonders',
  seats: { min: 2, max: 7 },
  sides: 'players',
  best: 'high',
  unit: 'VP',
  fields: [
    typed('military', 'Military', WONDERS_ICONS.military, { negative: true, rule: /shield|^Military/ }),
    rated('coins', 'Treasury', 1, WONDERS_ICONS.treasury, { note: '1 VP for every 3 coins', rule: /^\**Treasury/ }, 3),
    typed('wonder', 'Wonder', WONDERS_ICONS.wonder, { rule: /^Wonder|Wonder boards/ }),
    typed('civilian', 'Civilian (Blue)', WONDERS_ICONS.civilian, { short: 'Civilian', rule: /^Civilian/ }),
    typed('commercial', 'Commercial (Yellow)', WONDERS_ICONS.commercial, {
      short: 'Commerce',
      rule: /Commercial|Age III yellow/,
    }),
    typed('guilds', 'Guilds (Purple)', WONDERS_ICONS.guilds, { short: 'Guilds', rule: /Guilds?( \(purple\))?:/ }),
    symbol('tablets', 'Tablets'),
    symbol('compasses', 'Compasses', 'Compass'),
    symbol('gears', 'Gears'),
    {
      id: 'sets',
      label: 'Science sets',
      short: 'Sets',
      input: 'set',
      points: { each: 7 },
      set: ['tablets', 'compasses', 'gears'],
      icon: WONDERS_ICONS.sets,
      rule: /3 different symbols/,
    },
  ],
  ties: [{ id: 'coins', by: 'entered', label: 'coins' }],
  tied: (place) => `so they share ${place} place`,
};

/** A route's points by its length, the Route Scoring Table both rulebooks print. Europe has no 5, only it an 8. */
const ROUTES: readonly { cars: number; each: number; when?: 'usa' | 'europe' }[] = [
  { cars: 1, each: 1 },
  { cars: 2, each: 2 },
  { cars: 3, each: 4 },
  { cars: 4, each: 7 },
  { cars: 5, each: 10, when: 'usa' },
  { cars: 6, each: 15 },
  { cars: 8, each: 21, when: 'europe' },
];

/** The Longest Continuous Path card, the European Express in Europe; tied players each score it. */
const longestPath = (when: 'usa' | 'europe', label: string, short: string): PadField => ({
  id: 'longest',
  label,
  short,
  input: 'tick',
  points: { each: 10 },
  note: 'Everyone tied scores it',
  rule: /longest|^A continuous path|path counts|path length/i,
  icon: { glyph: 'road', tint: 'gold', picture: 'longest-path' },
  when,
});

export const TICKET_TO_RIDE: CodedPadSpec = {
  name: 'Ticket to Ride',
  seats: { min: 2, max: 5 },
  sides: 'players',
  best: 'high',
  unit: 'points',
  options: 'map',
  fields: [
    ...ROUTES.map(({ cars, each, when }): PadField => {
      const trains = `${cars} ${cars === 1 ? 'train' : 'trains'}`;
      return {
        id: `route-${cars}`,
        label: `${cars}-train routes`,
        short: trains,
        input: 'count',
        points: { each },
        max: 99,
        cars,
        rule: /^Score a route|Route Scoring Table|^A route of/,
        ...(when && { when }),
      };
    }),
    {
      id: 'tickets',
      label: 'Destination tickets',
      short: 'Tickets',
      note: '+ made, \u2212 missed',
      input: 'tickets',
      rule: /check each Destination|, subtract/,
      icon: { glyph: 'star', tint: 'green', picture: 'ticket-made' },
    },
    longestPath('usa', 'Longest Continuous Path', 'Longest'),
    longestPath('europe', 'European Express', 'Express'),
    // Every player starts with all three stations, and most build few.
    count(
      'stations',
      'Stations kept',
      4,
      { glyph: 'wonder', tint: 'purple', picture: 'station' },
      {
        short: 'Stations',
        max: 3,
        start: '3',
        rule: /Train Station/,
        when: 'europe',
      },
    ),
  ],
  // Both rulebooks' order, with stations in Europe only.
  ties: [
    { id: 'tickets', by: 'made', label: 'tickets completed' },
    { id: 'stations', by: 'entered', label: 'stations kept' },
    { id: 'longest', label: 'the longest path card', held: true },
  ],
  tied: (place) => `so they share ${place} place`,
};

/** A Dominion card that scores: what each is worth, and its picture under the drawn icon. */
const card = (id: string, label: string, points: PadPoints, picture: PictureName, extras?: Extras): PadField => ({
  id,
  label,
  input: 'count',
  points,
  max: 99,
  icon: { glyph: 'cards', tint: 'green', picture },
  ...extras,
});

/** The Kingdom cards that score are on the sheet only when picked: Gardens (base), the rest from Intrigue. */
export const DOMINION: CodedPadSpec = {
  name: 'Dominion',
  seats: { min: 2, max: 6 },
  sides: 'players',
  best: 'high',
  unit: 'VP',
  options: 'kingdom',
  fields: [
    card('estates', 'Estates', { each: 1 }, 'estate'),
    card('duchies', 'Duchies', { each: 3 }, 'duchy'),
    card('provinces', 'Provinces', { each: 6 }, 'province'),
    card('curses', 'Curses', { each: -1 }, 'curse'),
    card('gardens', 'Gardens', { each: 1, per: 10, of: 'deck' }, 'gardens', {
      when: 'gardens',
      note: '1 VP for every 10 cards in your deck',
    }),
    card('duke', 'Duke', { each: 1, of: 'duchies' }, 'duke', { when: 'duke', note: '1 VP for every Duchy' }),
    // Prints as Farm since 2023.
    card('harem', 'Harem (Farm)', { each: 2 }, 'harem', { when: 'harem', short: 'Harem' }),
    card('mill', 'Mill', { each: 1 }, 'mill', { when: 'mill' }),
    card('nobles', 'Nobles', { each: 2 }, 'nobles', { when: 'nobles' }),
    // Last, as Gardens is the only card that counts it.
    {
      id: 'deck',
      label: 'Cards in your deck',
      short: 'Deck',
      note: 'For Gardens',
      rule: /Gardens/,
      input: 'number',
      points: { each: 0 },
      max: 999,
      counted: true,
      icon: { glyph: 'cards', tint: 'gray' },
      when: 'gardens',
    },
  ],
  // The rulebook breaks a tie on turns, which no pad sees.
  tied: (place) => `so they share ${place} place, unless one of them had fewer turns`,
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
    Trees: /^Each (Linden|Beech scores|Oak)|^Horse/,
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
  const own = SHEET_ICONS[key];
  return {
    sides: 'players',
    best: card.direction,
    ...(SHEET_UNITS[key] && { unit: SHEET_UNITS[key] }),
    ...(own?.cover === undefined ? {} : { cover: own.cover }),
    fields: card.categories.map((c) => {
      const icon = own?.icons[c.label];
      const rule = SHEET_RULES[key]?.[c.label];
      const points = c.rate ? { each: c.rate.points, per: c.rate.count } : c.held === null ? null : { each: c.held };
      return {
        id: c.id,
        label: c.label,
        input: c.held === null ? 'number' : 'holder',
        ...(points ? { points } : {}),
        ...(/\btrack\b/i.test(c.label) ? { track: true as const, note: TRACK_NOTE } : {}),
        ...(icon ? { icon } : {}),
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
