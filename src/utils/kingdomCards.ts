/**
 * Dominion's 52 second-edition base and Intrigue Kingdom cards, plus the ten-card dealer. Pure; the
 * cards' pictures are in the database (`useKingdomPictures`).
 */

export type DominionSet = 'base' | 'intrigue';
export type KingdomSort = 'name' | 'bonus' | 'set' | 'cost';

/** The Kingdom cards that score, as the score sheet names their rows (data/pads.ts, DOMINION). */
type ScoringCard = 'gardens' | 'duke' | 'harem' | 'mill' | 'nobles';

export interface KingdomCardInfo {
  readonly name: string;
  readonly set: DominionSet;
  /** Coins, 2 to 6. */
  readonly cost: 2 | 3 | 4 | 5 | 6;
  /** The name on the newest printing, where it isn't `name`: picks are saved under `name`. */
  readonly title: string;
  /** What it does, for a screen reader and for a card with no picture. An attack's line says so. */
  readonly does: readonly string[];
  /** What its bonuses add up to: the cards, actions, buys and coins it gives. */
  readonly bonus: number;
  /** The score pad's Kingdom card this one is, where it scores points. */
  readonly scores?: ScoringCard;
}

const card = (
  name: string,
  set: DominionSet,
  cost: KingdomCardInfo['cost'],
  does: readonly string[],
  { title = name, bonus = 0, scores }: { title?: string; bonus?: number; scores?: ScoringCard } = {},
): KingdomCardInfo => ({ name, title, set, cost, does, bonus, scores });

/** How many cards a Kingdom has. */
export const KINGDOM_SIZE = 10;

export const KINGDOM_LIST: readonly KingdomCardInfo[] = [
  card('Artisan', 'base', 6, [
    'Gain a card costing up to 5 coins into your hand',
    'Put a card from your hand onto your deck',
  ]),
  card('Bandit', 'base', 5, ['Gain a Gold', 'Attack: other players trash a Silver card or a Gold card']),
  card('Bureaucrat', 'base', 4, ['Gain a Silver', 'Attack: other players put a Victory card on their deck']),
  card('Cellar', 'base', 2, ['+1 action', 'Discard X cards, gain X cards'], { bonus: 1 }),
  card('Chapel', 'base', 2, ['Trash up to 4 cards']),
  card('Council Room', 'base', 5, ['+4 cards, +1 buy', 'Other players draw a card'], { bonus: 5 }),
  card('Festival', 'base', 5, ['+2 actions, +1 buy, +2 coins'], { bonus: 5 }),
  card('Gardens', 'base', 4, ['1 victory point per 10 cards in your deck'], { scores: 'gardens' }),
  card('Harbinger', 'base', 3, ['+1 card, +1 action', 'May put a discard on your deck'], { bonus: 2 }),
  card('Laboratory', 'base', 5, ['+2 cards, +1 action'], { bonus: 3 }),
  card('Library', 'base', 5, ['Draw until you have 7 cards']),
  card('Market', 'base', 5, ['+1 card, +1 action, +1 buy', '+1 coin'], { bonus: 4 }),
  card('Merchant', 'base', 3, ['+1 card, +1 action', 'The first Silver you play gives 1 more coin'], { bonus: 2 }),
  card('Militia', 'base', 4, ['+2 coins', 'Attack: other players discard down to 3 cards'], { bonus: 2 }),
  card('Mine', 'base', 5, [
    'Trash a Copper card, gain a Silver card to your hand',
    'Trash a Silver card, gain a Gold card to your hand',
  ]),
  card('Moat', 'base', 2, ['+2 cards', 'Blocks Attacks'], { bonus: 2 }),
  card('Moneylender', 'base', 4, ['Trash a Copper for 3 coins']),
  card('Poacher', 'base', 4, ['+1 card, +1 action, +1 coin', 'Discard a card per empty supply pile'], { bonus: 3 }),
  card('Remodel', 'base', 4, ['Trash a card, then gain a card costing up to 2 coins more']),
  card('Sentry', 'base', 5, ['+1 card, +1 action', 'Look at the top 2 cards; trash, discard or keep each'], {
    bonus: 2,
  }),
  card('Smithy', 'base', 4, ['+3 cards'], { bonus: 3 }),
  card('Throne Room', 'base', 4, ['Play an Action twice']),
  card('Vassal', 'base', 3, ['+2 coins', 'Play the discarded top card if it is an Action'], { bonus: 2 }),
  card('Village', 'base', 3, ['+1 card, +2 actions'], { bonus: 3 }),
  card('Witch', 'base', 5, ['+2 cards', 'Attack: other players gain a Curse'], { bonus: 2 }),
  card('Workshop', 'base', 3, ['Gain a card costing up to 4 coins']),

  card('Baron', 'intrigue', 4, ['+1 buy', 'Discard an Estate for 4 coins, or gain an Estate'], { bonus: 1 }),
  card('Bridge', 'intrigue', 4, ['+1 buy, +1 coin', 'All cards cost 1 coin less this turn'], { bonus: 2 }),
  card('Conspirator', 'intrigue', 4, ['+2 coins', 'If you played 3 or more Actions, draw a card and get an action'], {
    bonus: 2,
  }),
  card('Courtier', 'intrigue', 5, ['Up to 4: +1 action, +1 buy, +3 coins, gain a Gold'], { bonus: 5 }),
  card('Courtyard', 'intrigue', 2, ['+3 cards', 'Put a card on your deck'], { bonus: 3 }),
  card('Diplomat', 'intrigue', 4, ['+2 cards', 'If you have 5 or fewer cards left, get 2 actions'], { bonus: 2 }),
  card('Duke', 'intrigue', 5, ['1 victory point per Duchy'], { scores: 'duke' }),
  card('Harem (Farm)', 'intrigue', 6, ['+2 coins', '2 victory points'], { title: 'Farm', bonus: 2, scores: 'harem' }),
  card('Ironworks', 'intrigue', 4, ['Gain a card costing up to 4 coins', 'The bonus depends on its type']),
  card('Lurker', 'intrigue', 2, ['+1 action', 'Trash an Action from the Supply, or gain an Action from the trash'], {
    bonus: 1,
  }),
  card('Masquerade', 'intrigue', 3, ['+2 cards', 'Everyone passes a card; you may trash one'], { bonus: 2 }),
  card('Mill', 'intrigue', 4, ['+1 card, +1 action', '1 victory point', 'Discard 2 cards, gain 2 coins'], {
    bonus: 2,
    scores: 'mill',
  }),
  card('Mining Village', 'intrigue', 4, ['+1 card, +2 actions', 'May trash it for 2 coins'], { bonus: 3 }),
  card(
    'Minion',
    'intrigue',
    5,
    ['+1 action', 'Attack: +2 coins, or you and players with 5 or more cards discard their hands and draw 4 cards'],
    { bonus: 3 },
  ),
  card('Nobles', 'intrigue', 6, ['+3 cards or +2 actions', '2 victory points'], { bonus: 5, scores: 'nobles' }),
  card('Patrol', 'intrigue', 5, ['+3 cards', 'Reveal 4 cards; Victory and Curse cards go to your hand'], { bonus: 3 }),
  card('Pawn', 'intrigue', 2, ['Any 2: +1 card, +1 action, +1 buy, +1 coin'], { bonus: 4 }),
  card('Replace', 'intrigue', 5, [
    'Trash a card, gain one costing up to 2 coins more',
    'Attack: if you gained a Victory card, other players gain a Curse',
  ]),
  card('Secret Passage', 'intrigue', 4, ['+2 cards, +1 action', 'Put a card from hand into your deck'], { bonus: 3 }),
  card('Shanty Town', 'intrigue', 3, ['+2 actions', 'If you have no Actions in hand, draw 2 cards'], { bonus: 2 }),
  card('Steward', 'intrigue', 3, ['+2 cards or +2 coins or trash 2 cards'], { bonus: 4 }),
  card(
    'Swindler',
    'intrigue',
    3,
    ['+2 coins', 'Attack: other players trash their top card and gain one of the same cost'],
    { bonus: 2 },
  ),
  card('Torturer', 'intrigue', 5, ['+3 cards', 'Attack: other players discard 2 cards or gain a Curse'], { bonus: 3 }),
  card('Trading Post', 'intrigue', 5, ['Trash 2 cards', 'Gain a Silver']),
  card('Upgrade', 'intrigue', 5, ['+1 card, +1 action', 'Trash a card, gain one costing exactly 1 coin more'], {
    bonus: 2,
  }),
  card(
    'Wishing Well',
    'intrigue',
    3,
    ['+1 card, +1 action', 'Name a card; if the top card matches, put it in your hand'],
    { bonus: 2 },
  ),
];

export const SORT_LABELS: Readonly<Record<KingdomSort, string>> = {
  name: 'Name A–Z',
  bonus: 'Most bonuses',
  set: 'Game',
  cost: 'Cost, low to high',
};

const byName = (a: KingdomCardInfo, b: KingdomCardInfo) => a.title.localeCompare(b.title);

/** The cards in `sort` order, ties broken by name. */
export function sortCards(list: readonly KingdomCardInfo[], sort: KingdomSort): KingdomCardInfo[] {
  const key = {
    name: byName,
    bonus: (a: KingdomCardInfo, b: KingdomCardInfo) => b.bonus - a.bonus,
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
 * Ten `pool` cards, or all if fewer. `evenCosts` picks round-robin across cost bands 2–6+ in fresh
 * order. `random` returns [0, 1).
 */
export function dealKingdom(pool: readonly KingdomCardInfo[], evenCosts: boolean, random: () => number): string[] {
  if (!evenCosts)
    return shuffled(pool, random)
      .slice(0, KINGDOM_SIZE)
      .map((c) => c.name);
  const bands = new Map<number, KingdomCardInfo[]>();
  for (const c of shuffled(pool, random)) {
    const band = Math.min(Math.max(c.cost, 2), 6);
    bands.set(band, [...(bands.get(band) ?? []), c]);
  }
  const picked: string[] = [];
  while (picked.length < KINGDOM_SIZE && [...bands.values()].some((b) => b.length > 0)) {
    for (const band of shuffled([...bands.keys()], random)) {
      const next = bands.get(band)!.pop();
      if (next && picked.length < KINGDOM_SIZE) picked.push(next.name);
    }
  }
  return picked;
}

/** Picker sets: base, or with Intrigue on its page. */
export const setsFor = (expansion: boolean): readonly DominionSet[] => (expansion ? ['base', 'intrigue'] : ['base']);

/** How many of the picked cards are in those sets, as the picker counts them. */
export const pickedIn = (picked: readonly string[], sets: readonly DominionSet[]): number =>
  KINGDOM_LIST.filter((c) => picked.includes(c.name) && sets.includes(c.set)).length;

/** The ten cards the rulebook has a first game use. */
export const FIRST_GAME: readonly string[] = [
  'Cellar',
  'Market',
  'Merchant',
  'Militia',
  'Mine',
  'Moat',
  'Remodel',
  'Smithy',
  'Village',
  'Workshop',
];
