/**
 * What the Rule Helper's campaign picker does to a game's cards. Dungeon Crawler Carl's lines are cut to the mode and
 * floor picked, by their ids. Hogwarts Battle's setup lines name the heroes picked. Pure.
 */
import type { GameCards } from '../data/gameCards';
import type { SetupLine } from '../data/setupTypes';
import { present } from '../../shared/must.ts';

export const DCC = 'dungeon-crawler-carl-unstoppable';
/** Each crawler's face at rest, by its picture's name: what the capsule shows. */
export const CRAWLER_AT_REST = { carl: 'grin', donut: 'open' };
export const FLOOR_COUNT = 3;
export const GAME_COUNT = 7;

export type Mode = 'campaign' | 'arcade';
export type Who = 'both' | 'carl' | 'donut';

export interface FloorView {
  mode: Mode;
  floor: number;
  /** Nothing cleared and no defeat on Floor 1 yet. */
  fresh: boolean;
}

const words = (list: string) => list.split(' ');

const CAMPAIGN_ONLY = {
  setup: words('s3 s4 s5 s6 s7 s8 s9 s10 achievements s23 s37'),
  howto: ['h71'],
  scoring: words('r8 r9 r10 r13 r14 r15'),
};
const ARCADE_ONLY = {
  setup: words('s11 s12 s13 s24'),
  howto: ['h36'],
  scoring: words('r6 r7 r18 r21 r25 r26 r27'),
};

/** How a floor stands in the campaign; Arcade has no record. */
export function floorStatus(at: { mode: Mode; cleared: number; next: number; tries: number }, floor: number): string {
  if (at.mode !== 'campaign') return '';
  if (floor <= at.cleared) return 'Cleared';
  if (floor !== at.next) return 'Later';
  return at.tries > 0 ? 'Try again' : 'Next';
}

/** The ids of the lines the picked mode and floor leave out. */
export function hiddenLines({ mode, floor, fresh }: FloorView, kind: 'setup' | 'howto' | 'scoring'): Set<string> {
  const campaign = mode === 'campaign';
  const hidden = new Set((campaign ? ARCADE_ONLY : CAMPAIGN_ONLY)[kind]);
  const hide = (ids: string) => words(ids).forEach((id) => hidden.add(id));
  if (kind === 'howto') {
    if (floor !== 1) hide('h36');
    if (floor !== 3) hide('h69');
    return hidden;
  }
  if (kind === 'scoring') return hidden;
  hide('s3');
  if (campaign) hide(fresh ? 's4 s5 s6' : 's7 s8 s9 s10');
  if (floor === 3) hide('achievements');
  // Races and classes come in Arcade, and in a campaign after two floors.
  hide(!campaign || floor === 3 ? 'player-mat gold' : 'race-class s35');
  return hidden;
}

/** Setup lines that name the floor, in the picked floor's words. */
function floorWords(floor: number): Readonly<Record<string, string | undefined>> {
  return {
    'floor-mat': `Find Floor ${floor}'s setup mat, labeled for Arcade/Campaign Mode, and place it on the table.`,
    'dungeon-deck':
      floor < 3
        ? `Set Floor ${floor}'s boss cards next to the floor mat.`
        : "Set Floor 3's quest cards next to the floor mat.",
    'threat-deck': `Shuffle Floor ${floor}'s threat cards and the additional threat cards separately. Stack them with the additional threats at the bottom.`,
    'floor-mat-setup': `Follow the Setup directions on Floor ${floor}'s mat.`,
  };
}

/** The cards of Dungeon Crawler Carl for one mode and floor. */
export function floorCards(cards: GameCards, view: FloorView): GameCards {
  const { setup, howto, scoring } = cards;
  const kept = <T extends { id: string }>(lines: readonly T[], kind: 'setup' | 'howto' | 'scoring') => {
    const hidden = hiddenLines(view, kind);
    return lines.filter((l) => !hidden.has(l.id));
  };
  const named = floorWords(view.floor);
  return {
    ...cards,
    ...(setup && {
      setup: {
        ...setup,
        lines: kept(setup.lines, 'setup').map((l) => {
          const own = named[l.id];
          return own === undefined ? l : { ...l, text: [own] };
        }),
      },
    }),
    ...(howto && { howto: { ...howto, lines: kept(howto.lines, 'howto') } }),
    ...(scoring && { scoring: { ...scoring, rules: kept(scoring.rules, 'scoring') } }),
  };
}

export const HEROES = [
  { key: 'harry', name: 'Harry' },
  { key: 'ron', name: 'Ron' },
  { key: 'hermione', name: 'Hermione' },
  { key: 'neville', name: 'Neville' },
] as const;
export type Hero = (typeof HEROES)[number]['key'];

const list = (items: readonly string[], joiner = 'and') =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')}${items.length > 2 ? ',' : ''} ${joiner} ${present(items.at(-1))}`;

/** The setup lines about choosing Heroes, with the ones picked. */
export function crewLine(text: string, heroes: readonly Hero[]): string {
  const names = HEROES.filter((h) => heroes.includes(h.key)).map((h) => h.name);
  const who = list(names);
  const own = list(names.map((n) => `${n}’s`));
  const swaps: readonly (readonly [RegExp, string])[] = [
    [
      /^Separate the 4 starting Hero decks by the Hero names on the bottom of the cards\./,
      `Find ${own} starting decks. The Hero’s name is at the bottom of each card.`,
    ],
    [
      /^Choose your Hero and place that Hero's oversized Turn Order and Hero cards face up above your Player Board\./,
      `Place the oversized Turn Order and Hero cards for ${who} face up, each above its Player Board.`,
    ],
    [/^Choose a Hero and take that Hero's deck of 10 starting cards\./, `Take ${own} decks of 10 starting cards.`],
    [
      /^Place your Hero's oversized Turn Order card and Hero card face up above your Player Board\./,
      `Place the oversized Turn Order and Hero cards for ${who} face up, each above its Player Board.`,
    ],
    [
      /^Each player chooses a Hero\. Place these face up above your Player Board:/,
      `For ${who}, place these face up above each Player Board:`,
    ],
    [
      /^Choose your Hero, and take your Game 3 Hero card and your Hero's deck of starting Hogwarts cards\./,
      `Take the Game 3 Hero cards and starting Hogwarts decks for ${who}.`,
    ],
    [
      /^Choose your Hero\. Place your Turn Order card and your Game 3 Hero card face up above your Player Board\./,
      `For ${who}, place the Turn Order card and Game 3 Hero card face up above each Player Board.`,
    ],
    [
      /^Choose your Hero and place the Hero card face up above your Player Board\./,
      `Place the Hero cards for ${who} face up, each above its Player Board.`,
    ],
    [
      /^Choose a Hero and place that Hero's new Expert Hero card above your Player Board\./,
      `Place the new Expert Hero cards for ${who} above their Player Boards.`,
    ],
    [/^Choose a Hero to go first\./, `Choose who goes first: ${list(names, 'or')}.`],
  ];
  return swaps.reduce((t, [from, to]) => t.replace(from, to), text);
}

/** Hogwarts Battle's setup lines, naming the heroes. */
export function crewLines(lines: readonly SetupLine[], heroes: readonly Hero[]): SetupLine[] {
  return lines.map((l) => ({
    ...l,
    text: l.text.map((t, i) => (i === 0 && typeof t === 'string' ? crewLine(t, heroes) : t)),
  }));
}
