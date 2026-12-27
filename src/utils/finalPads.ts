// The end-of-game pads with more than a box a row: 7 Wonders, Ticket to Ride and Dominion. Each is
// one description, saying what a player enters, the Results' rows, and how they add up and rank.
// FinalPad draws every one; the sums are sevenWonders.ts, ticketToRide.ts and dominion.ts.
import type { PictureName } from '../data/pads';
import type { FinalPadId, ScoreGlyph } from '../data/scoreCalculators';
import { BASE_CARDS, KINGDOM_CARDS, dominionBreakdown, type DominionTally, type KingdomCard } from './dominion';
import { isBoxText, num, showScore } from './scoreInput';
import { breakdown, standings, tieBreaks, type Tally } from './sevenWonders';
import { places, tieNotes } from './standings';
import {
  LONGEST_BONUS,
  ROUTE_LENGTHS,
  ROUTE_POINTS,
  STATION_POINTS,
  STATIONS,
  ttrBreakdown,
  ttrTieBreaks,
  type TtrMap,
  type TtrTally,
} from './ticketToRide';

/** A player's boxes as typed, by name. A nested group (routes) and the tickets keep their own shapes. */
export type FinalValues = Readonly<Record<string, unknown>>;

/** A Destination Ticket as typed. */
export interface TicketText {
  points: string;
  made: boolean;
}

/** An icon beside a box or a row: its drawing and its CSS colour. */
export interface FinalIcon {
  glyph: ScoreGlyph;
  color: string;
  /** Drawn in the glyph's place. */
  picture?: PictureName;
}

/** A counted thing with its own row: what it is, what one is worth, and what the count comes to. */
export interface FinalCount {
  /** What its row's id ends with. */
  id: string;
  /** Where its text is saved: in the player, or in the group's `under`. */
  key: string;
  label: string;
  worth: string;
  /** The most it takes. */
  max: number;
  /** A route's length, drawn as its train cars after the name, in an icon's place. */
  cars?: number;
  /** For a count too big to step to, typed in a box: what the box says it counts, one, then more. */
  unit?: readonly [string, string];
  icon?: FinalIcon;
  /** The line beside the label: "= 4 points". */
  text: (values: FinalValues, options: ReadonlySet<string>) => string;
  /** Shown only with this option on: a map, or a Kingdom card. */
  when?: string;
  /** A rule above the row. */
  divided?: boolean;
}

/** One part of a player's form. */
export type FinalInput =
  | {
      kind: 'box';
      key: string;
      label: string;
      unit: 'VP' | 'coins';
      icon: FinalIcon;
      negative?: boolean;
      /** A row worked out from the box, shown in a locked box beside it. */
      worked?: string;
    }
  /** 7 Wonders' science: a box a symbol, and the row's points beside them. */
  | { kind: 'symbols'; label: string; keys: readonly ScoreGlyph[]; color: string; row: string }
  | {
      kind: 'counts';
      /** A titled group, with its rows' sum beside the title. */
      title?: { text: string; row: string };
      /** The saved group the counts are kept in; without it, in the player. */
      under?: string;
      counts: readonly FinalCount[];
    }
  /** Ticket to Ride's Destination Tickets: each one's points, made or missed. */
  | { kind: 'tickets' }
  | { kind: 'tick'; key: string; label: Readonly<Record<string, string>>; note: string };

/** A row of the Results sheet. */
export interface FinalRow {
  id: string;
  label: string | Readonly<Record<string, string>>;
  icon: FinalIcon;
  when?: string;
  /** A line under a player's points: "from 7 coins". */
  from?: (values: FinalValues) => { said: string; text: string } | null;
}

export interface FinalSpec {
  name: string;
  seats: { min: number; max: number };
  unit: 'VP' | 'points';
  /** What the table picks that changes the pad: the map played, or the Kingdom's cards. */
  options?: 'map' | 'kingdom';
  inputs: readonly FinalInput[];
  rows: readonly FinalRow[];
  blank: () => Record<string, unknown>;
  /** Whether a saved player's boxes are ones this pad would write. */
  valid: (values: FinalValues) => boolean;
  hasScores: (values: FinalValues) => boolean;
  /** Each row's points and the `total`. */
  score: (values: FinalValues, options: ReadonlySet<string>) => Readonly<Record<string, number>>;
  /** Each player's place, and a line for each tie once anyone has scored. */
  rank: (
    names: readonly string[],
    players: readonly FinalValues[],
    options: ReadonlySet<string>,
  ) => { placed: readonly number[]; notes: readonly string[] };
  /** A score as the Results sheet shows it. */
  show: (n: number) => string;
}

/** A box's text, '' for one never typed in. */
export const textOf = (values: FinalValues, key: string): string => (values[key] as string | undefined) ?? '';

const blankOf = (keys: readonly string[]) => () => Object.fromEntries(keys.map((k) => [k, '']));
const allBoxes = (keys: readonly string[]) => (v: FinalValues) => keys.every((k) => isBoxText(v[k]));

/* 7 Wonders */

const WONDER_COLORS = {
  military: '#d44',
  treasury: '#c90',
  wonder: '#a87b4f',
  civilian: '#3b82f6',
  science: 'var(--color-science)',
  commercial: '#ca8a04',
  guilds: '#8b5cf6',
} as const;

const SYMBOLS = ['tablets', 'compasses', 'gears'] as const;
const WONDER_KEYS = ['military', 'coins', 'wonder', 'civilian', ...SYMBOLS, 'commercial', 'guilds'] as const;

const wonderTally = (v: FinalValues): Tally => ({
  military: num(textOf(v, 'military')),
  coins: num(textOf(v, 'coins')),
  wonder: num(textOf(v, 'wonder')),
  civilian: num(textOf(v, 'civilian')),
  commercial: num(textOf(v, 'commercial')),
  guilds: num(textOf(v, 'guilds')),
  symbols: {
    tablets: num(textOf(v, 'tablets')),
    compasses: num(textOf(v, 'compasses')),
    gears: num(textOf(v, 'gears')),
  },
});

type WonderRow = keyof typeof WONDER_COLORS;
const wonderIcon = (row: WonderRow): FinalIcon => ({ glyph: row, color: WONDER_COLORS[row] });
const wonderRow = (id: WonderRow, label: string): FinalRow => ({ id, label, icon: wonderIcon(id) });

/** A box of 7 Wonders' points, or of the coins that make Treasury's. */
const wonderBox = (key: string, label: string, row: WonderRow): Extract<FinalInput, { kind: 'box' }> => ({
  kind: 'box',
  key,
  label,
  unit: 'VP',
  icon: wonderIcon(row),
});

const SEVEN_WONDERS: FinalSpec = {
  name: '7 Wonders',
  seats: { min: 2, max: 7 },
  unit: 'VP',
  inputs: [
    { ...wonderBox('military', 'Military', 'military'), negative: true },
    { ...wonderBox('coins', 'Treasury', 'treasury'), unit: 'coins', worked: 'treasury' },
    wonderBox('wonder', 'Wonder', 'wonder'),
    wonderBox('civilian', 'Civilian (Blue)', 'civilian'),
    wonderBox('commercial', 'Commercial (Yellow)', 'commercial'),
    wonderBox('guilds', 'Guilds (Purple)', 'guilds'),
    { kind: 'symbols', label: 'Science (Green)', keys: SYMBOLS, color: WONDER_COLORS.science, row: 'science' },
  ],
  rows: [
    wonderRow('military', 'Military'),
    {
      ...wonderRow('treasury', 'Treasury'),
      from: (v) => {
        const coins = num(textOf(v, 'coins'));
        return coins > 0 ? { said: ', from ', text: `${coins} coins` } : null;
      },
    },
    wonderRow('wonder', 'Wonder'),
    wonderRow('civilian', 'Civilian'),
    wonderRow('science', 'Science'),
    wonderRow('commercial', 'Commercial'),
    wonderRow('guilds', 'Guilds'),
  ],
  blank: blankOf(WONDER_KEYS),
  valid: allBoxes(WONDER_KEYS),
  hasScores: (v) => WONDER_KEYS.some((k) => num(textOf(v, k)) !== 0),
  score: (v) => ({ ...breakdown(wonderTally(v)) }),
  rank: (names, players) => {
    const sheet = players.map((v) => breakdown(wonderTally(v)));
    const coins = players.map((v) => num(textOf(v, 'coins')));
    const ranked = standings(sheet.map((s, i) => ({ total: s.total, coins: coins[i]! })));
    const placed = players.map((_, i) => ranked.find((s) => s.player === i)!.place);
    // Before anyone has scored, everyone ties on 0: nobody has won yet.
    const notes = players.some((v) => SEVEN_WONDERS.hasScores(v))
      ? tieBreaks(
          ranked.map((s) => ({
            name: names[s.player]!,
            total: sheet[s.player]!.total,
            coins: coins[s.player]!,
            place: s.place,
          })),
        )
      : [];
    return { placed, notes };
  },
  show: String,
};

/* Ticket to Ride */

// Every length either map has, so a player's routes survive a change of map.
const LENGTHS = [...new Set([...ROUTE_LENGTHS.usa, ...ROUTE_LENGTHS.europe])];

const pts = (n: number) => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;

const mapOf = (options: ReadonlySet<string>): TtrMap => (options.has('europe') ? 'europe' : 'usa');

const routesOf = (v: FinalValues) => v.routes as Readonly<Record<string, string>>;
export const ticketsOf = (v: FinalValues) => v.tickets as readonly TicketText[];

const ttrTally = (v: FinalValues): TtrTally => ({
  routes: Object.fromEntries(LENGTHS.map((l) => [l, num(routesOf(v)[l] ?? '')])),
  tickets: ticketsOf(v).map((t) => ({ points: num(t.points), made: t.made })),
  longest: v.longest === true,
  stationsLeft: num(textOf(v, 'stations')),
});

const ttrIcons = {
  routes: { glyph: 'road', color: 'var(--color-blue)', picture: 'route' },
  made: { glyph: 'star', color: 'var(--color-ok-fg)', picture: 'ticket-made' },
  missed: { glyph: 'skull', color: 'var(--color-error-fg)', picture: 'ticket-missed' },
  longest: { glyph: 'road', color: 'var(--color-award-fg)', picture: 'longest-path' },
  stations: { glyph: 'wonder', color: 'var(--color-version-fg)', picture: 'station' },
} as const satisfies Record<string, FinalIcon>;

const LONGEST = { usa: 'Longest Continuous Path', europe: 'European Express' } as const;

const routeCount = (len: number): FinalCount => {
  const maps = (['usa', 'europe'] as const).filter((m) => ROUTE_LENGTHS[m].includes(len));
  return {
    id: `route-${len}`,
    key: String(len),
    label: `${len}-train ${len === 1 ? 'route' : 'routes'}`,
    worth: `${pts(ROUTE_POINTS[len]!)} each`,
    max: 99,
    cars: len,
    text: (v) => `= ${pts(num(routesOf(v)[len] ?? '') * ROUTE_POINTS[len]!)}`,
    // A length only one map has is that map's alone.
    ...(maps.length === 1 && { when: maps[0] }),
  };
};

const TICKET_TO_RIDE: FinalSpec = {
  name: 'Ticket to Ride',
  seats: { min: 2, max: 5 },
  unit: 'points',
  options: 'map',
  inputs: [
    {
      kind: 'counts',
      title: { text: 'Routes', row: 'routes' },
      under: 'routes',
      counts: LENGTHS.map(routeCount),
    },
    { kind: 'tickets' },
    {
      kind: 'tick',
      key: 'longest',
      label: LONGEST,
      note: `+${LONGEST_BONUS}; every player tied for the longest scores it`,
    },
    {
      kind: 'counts',
      counts: [
        {
          id: 'stations',
          key: 'stations',
          label: 'Stations kept',
          worth: `${pts(STATION_POINTS)} each, of ${STATIONS}`,
          max: STATIONS,
          icon: ttrIcons.stations,
          text: (v) => `= ${pts(ttrBreakdown('europe', ttrTally(v)).stations)}`,
          when: 'europe',
          divided: true,
        },
      ],
    },
  ],
  rows: [
    { id: 'routes', label: 'Routes', icon: ttrIcons.routes },
    { id: 'made', label: 'Tickets completed', icon: ttrIcons.made },
    { id: 'missed', label: 'Tickets missed', icon: ttrIcons.missed },
    { id: 'longest', label: { usa: 'Longest Path', europe: LONGEST.europe }, icon: ttrIcons.longest },
    { id: 'stations', label: 'Stations', icon: ttrIcons.stations, when: 'europe' },
  ],
  // Every player starts with all three stations, and most build few.
  blank: () => ({
    routes: Object.fromEntries(LENGTHS.map((l) => [l, ''])),
    tickets: [],
    longest: false,
    stations: String(STATIONS),
  }),
  // A saved null throws here, which the pad reads as no saved game, as it does a false.
  valid: (v) =>
    typeof v.routes === 'object' &&
    LENGTHS.every((l) => isBoxText(routesOf(v)[l])) &&
    Array.isArray(v.tickets) &&
    ticketsOf(v).every((t) => isBoxText(t.points) && typeof t.made === 'boolean') &&
    typeof v.longest === 'boolean' &&
    isBoxText(v.stations),
  hasScores: (v) =>
    LENGTHS.some((l) => num(routesOf(v)[l] ?? '') > 0) ||
    ticketsOf(v).some((t) => num(t.points) > 0) ||
    v.longest === true ||
    v.stations !== String(STATIONS),
  score: (v, options) => ({ ...ttrBreakdown(mapOf(options), ttrTally(v)) }),
  rank: (names, players, options) => {
    const map = mapOf(options);
    const tallies = players.map(ttrTally);
    const totals = tallies.map((t) => ttrBreakdown(map, t).total);
    const breaks = ttrTieBreaks(map, tallies);
    const notes = players.some((v) => TICKET_TO_RIDE.hasScores(v))
      ? tieNotes(names, totals.map(pts), totals, breaks)
      : [];
    return { placed: places(totals, breaks), notes };
  },
  show: showScore,
};

/* Dominion */

const vp = (n: number) => `${showScore(n)} VP`;

const DOMINION_KEYS = [...BASE_CARDS.map((c) => c.key), ...KINGDOM_CARDS.map((c) => c.key), 'deck'] as const;

const dominionTally = (v: FinalValues) =>
  Object.fromEntries(DOMINION_KEYS.map((k) => [k, num(textOf(v, k))])) as DominionTally;

const kingdomOf = (options: ReadonlySet<string>) => options as ReadonlySet<KingdomCard>;

const dominionIcons: Readonly<Record<string, FinalIcon>> = {
  estates: { glyph: 'tile', color: 'var(--color-ok-fg)', picture: 'estate' },
  duchies: { glyph: 'civilian', color: 'var(--color-ok-fg)', picture: 'duchy' },
  provinces: { glyph: 'wonder', color: 'var(--color-ok-fg)', picture: 'province' },
  curses: { glyph: 'skull', color: 'var(--color-version-fg)', picture: 'curse' },
  gardens: { glyph: 'food', color: 'var(--color-ok-fg)', picture: 'gardens' },
  duke: { glyph: 'person', color: 'var(--color-blue)', picture: 'duke' },
  harem: { glyph: 'coin', color: 'var(--color-award-fg)', picture: 'harem' },
  mill: { glyph: 'columns', color: 'var(--color-warn-fg)', picture: 'mill' },
  nobles: { glyph: 'mask', color: 'var(--color-version-fg)', picture: 'nobles' },
  deck: { glyph: 'cards', color: 'var(--color-text3)' },
};

const cardCount = (key: string, label: string, worth: string, when?: string): FinalCount => ({
  id: key,
  key,
  label,
  worth,
  max: 99,
  icon: dominionIcons[key]!,
  text: (v, options) =>
    `= ${vp((dominionBreakdown(dominionTally(v), kingdomOf(options)) as Readonly<Record<string, number>>)[key]!)}`,
  when,
});

const DOMINION: FinalSpec = {
  name: 'Dominion',
  seats: { min: 2, max: 6 },
  unit: 'VP',
  options: 'kingdom',
  inputs: [
    {
      kind: 'counts',
      counts: [
        ...BASE_CARDS.map((c) => cardCount(c.key, c.name, `${showScore(c.vp)} VP each`)),
        ...KINGDOM_CARDS.map((c) => cardCount(c.key, c.name, c.worth, c.key)),
        {
          id: 'deck',
          key: 'deck',
          label: 'Cards in your deck',
          worth: 'For Gardens',
          max: 999,
          unit: ['card', 'cards'],
          icon: dominionIcons.deck!,
          text: (v) => `${Math.floor(num(textOf(v, 'deck')) / 10)} VP a Gardens`,
          when: 'gardens',
        },
      ],
    },
  ],
  rows: [
    ...BASE_CARDS.map((c) => ({ id: c.key, label: c.name, icon: dominionIcons[c.key]! })),
    ...KINGDOM_CARDS.map((c) => ({ id: c.key, label: c.name, icon: dominionIcons[c.key]!, when: c.key })),
  ],
  blank: blankOf(DOMINION_KEYS),
  valid: allBoxes(DOMINION_KEYS),
  hasScores: (v) => DOMINION_KEYS.some((k) => num(textOf(v, k)) > 0),
  score: (v, options) => ({ ...dominionBreakdown(dominionTally(v), kingdomOf(options)) }),
  // Ties are left to the table: the rulebook counts turns, which no pad sees.
  rank: (names, players, options) => {
    const totals = players.map((v) => dominionBreakdown(dominionTally(v), kingdomOf(options)).total);
    const notes = players.some((v) => DOMINION.hasScores(v))
      ? tieNotes(
          names,
          totals.map(vp),
          totals,
          [],
          (place) => `so they share ${place} place, unless one of them had fewer turns`,
        )
      : [];
    return { placed: places(totals), notes };
  },
  show: showScore,
};

export const FINAL_PADS: Readonly<Record<FinalPadId, FinalSpec>> = {
  '7-wonders': SEVEN_WONDERS,
  'ticket-to-ride': TICKET_TO_RIDE,
  dominion: DOMINION,
};
