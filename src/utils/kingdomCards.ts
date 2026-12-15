import type { KingdomCard } from './dominion';

/**
 * The 52 Kingdom cards of Dominion's second-edition base game and
 * Intrigue, written as the little pills the Kingdom picker draws (a card's
 * bonuses, as icons and numbers, read from the rulebooks) and the dealer
 * that picks ten of them. Pure data and logic: the pad's pictures live in
 * `KingdomPicker` and `KingdomPills`.
 */

export type DominionSet = 'base' | 'intrigue';
export type KingdomSort = 'name' | 'bonus' | 'set' | 'cost';

export type IconName = 'card' | 'action' | 'buy' | 'trash' | 'people' | 'eye' | 'check' | 'vp' | 'block' | 'sword';
export type Band = 'copper' | 'silver' | 'gold' | 'duchy' | 'curse' | 'estate';

/** One piece of a pill: words, an icon, a numbered coin, a card's banner, muted words, or words held at a fixed width. */
export type Token =
  | string
  | { readonly icon: IconName }
  | { readonly coin: 1 | 2 | 3 | 4 | 5 }
  | { readonly band: Band; readonly height?: number; readonly width?: number }
  | { readonly muted: string }
  | { readonly fixed: string };

/** How tightly a pill is packed, for the few that would not fit a half-width card otherwise. */
interface PillFormat {
  readonly gap?: number;
  readonly padding?: number;
  /** An icon's height in px, where 12 rather than 14 keeps the pill inside its card. */
  readonly icon?: number;
}

export interface Pill {
  /** What the pill says in a sentence: its screen-reader name, and the long description's text. */
  readonly label: string;
  readonly tokens: readonly Token[];
  /** A count pill (+2 cards): the same 44px wide in every card. */
  readonly count?: boolean;
  /** Fills the card's width on its own row. */
  readonly full?: boolean;
  /** A set width in px. */
  readonly width?: number;
  readonly format?: PillFormat;
  /** How many cards, actions, buys or coins it gives, for sorting by bonuses. */
  readonly bonus?: number;
}

/** A row of pills; a plain string between them is a muted word ("or", "/", "Any 2:"). */
export type Row = readonly (Pill | string)[];

export interface KingdomCardInfo {
  readonly name: string;
  readonly set: DominionSet;
  /** Coins, 2 to 6. */
  readonly cost: 2 | 3 | 4 | 5 | 6;
  readonly attack: boolean;
  readonly rows: readonly Row[];
  /** A line of plain words for what no pill says. */
  readonly note?: string;
  /** The score pad's Kingdom card this one is, where it scores points. */
  readonly scores?: KingdomCard;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const count = (n: number, noun: 'card' | 'action' | 'buy', plus = true): Pill => ({
  label: `+${plural(n, noun)}`,
  tokens: [`${plus ? '+' : ''}${n}`, { icon: noun }],
  count: true,
  bonus: n,
});
const cards = (n: number) => count(n, 'card');
const actions = (n: number) => count(n, 'action');
const buys = (n: number) => count(n, 'buy');
const coins = (n: 1 | 2 | 3): Pill => ({
  label: `+${plural(n, 'coin')}`,
  tokens: ['+', { coin: n }],
  count: true,
  bonus: n,
});
const points = (n: number, width?: number): Pill => ({
  label: plural(n, 'victory point'),
  tokens: [`${n}`, { icon: 'vp' }],
  count: width === undefined,
  width,
});
const perTen: Pill = { label: 'Per 10 cards in your deck', tokens: ['10', { icon: 'card' }], count: true };

const pill = (label: string, tokens: readonly Token[], rest: Partial<Pill> = {}): Pill => ({ label, tokens, ...rest });
/** What happens to the other players: marked with the people icon, and said so aloud. */
const others = (label: string, tokens: readonly Token[], rest: Partial<Pill> = {}): Pill =>
  pill(`Other players: ${label}`, [{ icon: 'people' }, ...tokens], rest);
const gain = (band: Band, width?: number): Pill =>
  pill(
    `Gain a ${band[0]!.toUpperCase()}${band.slice(1)}`,
    ['+', { band }],
    width === undefined ? { full: true } : { width },
  );

const TIGHT: PillFormat = { gap: 2, padding: 3 };
const TIGHTER: PillFormat = { gap: 1, padding: 3, icon: 12 };
const TRASH = { icon: 'trash' } as const;
const CARD = { icon: 'card' } as const;
const ACTION = { icon: 'action' } as const;
const OR = { muted: 'or' } as const;
const trashThenGain = (label: string, tail: readonly Token[]): Pill =>
  pill(label, [TRASH, CARD, '?', '→ +1', CARD, ...tail], { full: true, format: TIGHTER });
const mine = (from: 'copper' | 'silver', to: 'silver' | 'gold'): Pill =>
  pill(
    `Trash a ${from[0]!.toUpperCase()}${from.slice(1)} card, gain a ${to[0]!.toUpperCase()}${to.slice(1)} card to your hand`,
    [TRASH, { band: from, height: 10 }, '→', '+', { band: to, height: 10 }],
    { full: true, format: TIGHT },
  );

const card = (
  name: string,
  set: DominionSet,
  cost: KingdomCardInfo['cost'],
  rows: readonly Row[],
  rest: { attack?: true; note?: string; scores?: KingdomCard } = {},
): KingdomCardInfo => ({ name, set, cost, attack: rest.attack === true, rows, note: rest.note, scores: rest.scores });

export const KINGDOM_LIST: readonly KingdomCardInfo[] = [
  card('Artisan', 'base', 6, [
    [
      pill('Gain a card costing up to 5 coins into your hand', ['+1', CARD, 'up to', { coin: 5 }, '→ hand'], {
        full: true,
      }),
    ],
    [pill('Put a card from your hand onto your deck', ['Put', CARD, 'on deck'], { full: true })],
  ]),
  card(
    'Bandit',
    'base',
    5,
    [
      [gain('gold')],
      [
        others(
          'trash a Silver card or a Gold card',
          [TRASH, { band: 'silver', height: 11 }, OR, { band: 'gold', height: 11 }],
          {
            full: true,
            format: TIGHT,
          },
        ),
      ],
    ],
    { attack: true },
  ),
  card(
    'Bureaucrat',
    'base',
    4,
    [[gain('silver')], [others('put a Victory card on your deck', ['Victory on deck'], { full: true })]],
    { attack: true },
  ),
  card('Cellar', 'base', 2, [[actions(1)], [pill('Discard X cards, gain X cards', ['−X', CARD, '→', '+X', CARD])]]),
  card('Chapel', 'base', 2, [[pill('Trash up to 4 cards', [TRASH, 'up to 4', CARD])]]),
  card('Council Room', 'base', 5, [[cards(4), buys(1)], [others('draw a card', ['+1', CARD])]]),
  card('Festival', 'base', 5, [[actions(2), buys(1), coins(2)]]),
  card('Gardens', 'base', 4, [[points(1), '/', perTen]], { scores: 'gardens' }),
  card('Harbinger', 'base', 3, [[cards(1), actions(1)]], { note: 'May put a discard on your deck' }),
  card('Laboratory', 'base', 5, [[cards(2), actions(1)]]),
  card('Library', 'base', 5, [[pill('Draw until you have 7 cards', ['Draw to 7', CARD])]]),
  card('Market', 'base', 5, [[cards(1), actions(1), buys(1)], [coins(1)]]),
  card('Merchant', 'base', 3, [
    [cards(1), actions(1)],
    [pill('The first Silver you play gives 1 more coin', ['Play', { band: 'silver' }, '?', '→ +1', { coin: 1 }])],
  ]),
  card('Militia', 'base', 4, [[coins(2), others('discard down to 3 cards', ['−3', CARD])]], { attack: true }),
  card('Mine', 'base', 5, [[mine('copper', 'silver')], [mine('silver', 'gold')]]),
  card('Moat', 'base', 2, [
    [cards(2), pill('Blocks Attacks', [{ icon: 'block' }, { icon: 'sword' }], { count: true })],
  ]),
  card('Moneylender', 'base', 4, [
    [pill('Trash a Copper for 3 coins', [TRASH, { band: 'copper', height: 11 }, '→', '+', { coin: 3 }])],
  ]),
  card('Poacher', 'base', 4, [
    [cards(1), actions(1), coins(1)],
    [pill('Discard a card per empty supply pile', ['−', CARD, '/ empty pile'], { full: true })],
  ]),
  card('Remodel', 'base', 4, [
    [trashThenGain('Trash a card, then gain a card costing up to 2 coins more', ['up to', { coin: 2 }, 'more'])],
  ]),
  card('Sentry', 'base', 5, [
    [cards(1), actions(1)],
    [
      pill(
        'Look at the top 2 cards; trash, discard or keep each',
        [{ icon: 'eye' }, '2', CARD, '→', TRASH, OR, '−', CARD, OR, { icon: 'check' }],
        { full: true, format: { gap: 2, padding: 3, icon: 12 } },
      ),
    ],
  ]),
  card('Smithy', 'base', 4, [[cards(3)]]),
  card('Throne Room', 'base', 4, [[pill('Play an Action twice', ['Play', ACTION, '×2'])]]),
  card('Vassal', 'base', 3, [[coins(2)], [pill('Play the discarded top card if it is an Action', ['Play top', CARD])]]),
  card('Village', 'base', 3, [[cards(1), actions(2)]]),
  card('Witch', 'base', 5, [[cards(2), others('gain a Curse', ['+', { band: 'curse' }])]], { attack: true }),
  card('Workshop', 'base', 3, [
    [pill('Gain a card costing up to 4 coins', ['+1', CARD, 'costing up to', { coin: 4 }], { full: true })],
  ]),

  card('Baron', 'intrigue', 4, [
    [buys(1)],
    [
      pill(
        'Discard an Estate for 4 coins, or gain an Estate',
        [TRASH, { band: 'estate', height: 7 }, '→', { coin: 4 }, 'or', { band: 'estate', height: 7 }],
        { full: true, format: { gap: 2, padding: 3, icon: 12 } },
      ),
    ],
  ]),
  card('Bridge', 'intrigue', 4, [
    [buys(1), coins(1)],
    [pill('All cards cost 1 coin less this turn', [CARD, 'cost −', { coin: 1 }])],
  ]),
  card('Conspirator', 'intrigue', 4, [
    [coins(2)],
    [
      pill(
        'If you played 3 or more Actions, draw a card and get an action',
        ['Play 3+', ACTION, '?', '→ +1', CARD, '+1', ACTION],
        { full: true, format: TIGHT },
      ),
    ],
  ]),
  card('Courtier', 'intrigue', 5, [
    ['Any 2:', actions(1), buys(1)],
    [coins(3), gain('gold', 72)],
  ]),
  card('Courtyard', 'intrigue', 2, [[cards(3)]], { note: 'Put a card on your deck' }),
  card('Diplomat', 'intrigue', 4, [
    [cards(2)],
    [pill('If you have 5 or fewer cards left, get 2 actions', ['≤5', CARD, '?', '→ +2', ACTION])],
  ]),
  card('Duke', 'intrigue', 5, [[points(1, 58), '/', pill('Duchy', [{ band: 'duchy', height: 10 }], { width: 58 })]], {
    scores: 'duke',
  }),
  card('Harem (Farm)', 'intrigue', 6, [[coins(2), points(2)]], { scores: 'harem' }),
  card(
    'Ironworks',
    'intrigue',
    4,
    [[pill('Gain a card costing up to 4 coins', ['+1', CARD, 'up to', { coin: 4 }], { full: true })]],
    { note: 'The bonus depends on its type' },
  ),
  card('Lurker', 'intrigue', 2, [
    [actions(1)],
    [pill('Trash an Action from the Supply, or gain an Action from the trash', [TRASH, ACTION, OR, '+', ACTION])],
  ]),
  card('Masquerade', 'intrigue', 3, [[cards(2)]], { note: 'Everyone passes a card; you may trash one' }),
  card(
    'Mill',
    'intrigue',
    4,
    [[cards(1), actions(1), points(1)], [pill('Discard 2 cards, gain 2 coins', ['−2', CARD, '→', '+', { coin: 2 }])]],
    { scores: 'mill' },
  ),
  card('Mining Village', 'intrigue', 4, [
    [cards(1), actions(2), pill('May trash it for 2 coins', [TRASH, '→ +', { coin: 2 }])],
  ]),
  card(
    'Minion',
    'intrigue',
    5,
    [[actions(1)], [coins(2), 'or', pill('Discard your hand and draw 4 cards', ['Redraw'])]],
    { attack: true },
  ),
  card('Nobles', 'intrigue', 6, [[cards(3), 'or', actions(2)], [points(2)]], { scores: 'nobles' }),
  card('Patrol', 'intrigue', 5, [
    [cards(3), pill('Reveal 4 cards', [{ icon: 'eye' }, '4', CARD], { width: 93 })],
    [
      pill('Victory and Curse cards go to your hand', ['+', { band: 'curse', height: 11 }, '+', { icon: 'vp' }], {
        width: 93,
      }),
    ],
  ]),
  card('Pawn', 'intrigue', 2, [
    ['Any 2:', cards(1), actions(1)],
    [buys(1), coins(1)],
  ]),
  card(
    'Replace',
    'intrigue',
    5,
    [
      [
        pill(
          'Trash a card, gain one costing up to 2 coins more',
          [TRASH, CARD, '→ +1', CARD, 'up to', { coin: 2 }, 'more'],
          {
            full: true,
            format: TIGHTER,
          },
        ),
      ],
      [
        others(
          'if you gained a Victory card, gain a Curse',
          [{ icon: 'vp' }, '?', '+', { band: 'curse', height: 11 }],
          {
            full: true,
          },
        ),
      ],
    ],
    { attack: true },
  ),
  card('Secret Passage', 'intrigue', 4, [[cards(2), actions(1)]], { note: 'Put a card from hand into your deck' }),
  card('Shanty Town', 'intrigue', 3, [
    [actions(2)],
    [pill('If you have no Actions in hand, draw 2 cards', ['No', ACTION, '?', '→ +2', CARD])],
  ]),
  card('Steward', 'intrigue', 3, [
    [cards(2), 'or', coins(2)],
    ['or', pill('Trash 2 cards', [TRASH, '2', CARD])],
  ]),
  card('Swindler', 'intrigue', 3, [[coins(2)]], { attack: true, note: 'Others trash top card, gain same cost' }),
  card(
    'Torturer',
    'intrigue',
    5,
    [
      [cards(3)],
      [others('discard 2 cards or gain a Curse', ['−2', CARD, OR, '+', { band: 'curse', height: 11 }], { full: true })],
    ],
    { attack: true },
  ),
  card('Trading Post', 'intrigue', 5, [[pill('Trash 2 cards', [TRASH, '2', CARD], { full: true })], [gain('silver')]]),
  card('Upgrade', 'intrigue', 5, [
    [cards(1), actions(1)],
    [trashThenGain('Trash a card, gain one costing exactly 1 coin more', [{ coin: 1 }, 'more'])],
  ]),
  card('Wishing Well', 'intrigue', 3, [
    [cards(1), actions(1)],
    [
      pill(
        'Name a card; if the top card matches, put it in your hand',
        [{ fixed: 'Name' }, CARD, { fixed: '= top' }, CARD, { fixed: '→ +1' }, CARD],
        { full: true },
      ),
    ],
  ]),
];

/** What a card's bonuses add up to (cards, actions, buys and coins it gives). */
export function bonusOf(c: KingdomCardInfo): number {
  return c.rows.flat().reduce((sum, p) => sum + (typeof p === 'string' ? 0 : (p.bonus ?? 0)), 0);
}

export const SORT_LABELS: Readonly<Record<KingdomSort, string>> = {
  name: 'Name A–Z',
  bonus: 'Most bonuses',
  set: 'Game',
  cost: 'Cost, low to high',
};

const byName = (a: KingdomCardInfo, b: KingdomCardInfo) => a.name.localeCompare(b.name);

/** The cards in `sort` order, ties broken by name. */
export function sortCards(list: readonly KingdomCardInfo[], sort: KingdomSort): KingdomCardInfo[] {
  const key = {
    name: byName,
    bonus: (a: KingdomCardInfo, b: KingdomCardInfo) => bonusOf(b) - bonusOf(a),
    set: (a: KingdomCardInfo, b: KingdomCardInfo) => Number(a.set === 'intrigue') - Number(b.set === 'intrigue'),
    cost: (a: KingdomCardInfo, b: KingdomCardInfo) => a.cost - b.cost,
  }[sort];
  return [...list].sort((a, b) => key(a, b) || byName(a, b));
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Ten cards of `pool`, or all of them when there are fewer. `evenCosts`
 * spreads them over the cost bands 2, 3, 4, 5 and 6+: it takes one card
 * from each band in a fresh order, round after round, until ten are
 * picked. `random` returns [0, 1).
 */
export function dealKingdom(pool: readonly KingdomCardInfo[], evenCosts: boolean, random: () => number): string[] {
  if (!evenCosts)
    return shuffled(pool, random)
      .slice(0, 10)
      .map((c) => c.name);
  const bands = new Map<number, KingdomCardInfo[]>();
  for (const c of shuffled(pool, random)) {
    const band = Math.min(Math.max(c.cost, 2), 6);
    bands.set(band, [...(bands.get(band) ?? []), c]);
  }
  const picked: string[] = [];
  while (picked.length < 10 && [...bands.values()].some((b) => b.length > 0)) {
    for (const band of shuffled([...bands.keys()], random)) {
      const next = bands.get(band)!.pop();
      if (next && picked.length < 10) picked.push(next.name);
    }
  }
  return picked;
}
