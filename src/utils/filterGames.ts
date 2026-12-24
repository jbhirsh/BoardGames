import type {
  BaseSort,
  ColumnSort,
  Game,
  FilterState,
  Filterable,
  GroupId,
  SortMode,
  SubGame,
  TimeBudget,
  WishlistItem,
  WishlistType,
} from '../data/types';
import { GROUP_ORDER, KW, TIME_BUDGETS, WISHLIST_TYPE_ORDER } from '../data/keywords';
import { anyFilterOn } from './filterState';
import { parseSearch } from './searchQuery';

// One Filterable pipeline for collection and wishlist: filterItems, own grouping, groupItems.
// Players and time keep a game if it or one inner game fits both (decks only inner). Search matches
// inner names too.

/**
 * Apply the filter bar to any Filterable list. `groupIndex` orders items for
 * the "group" sort; each list decides what its groups are.
 */
function filterItems<T extends Filterable>(items: T[], state: FilterState, groupIndex: (item: T) => number): T[] {
  const parsed = parseSearch(state.search);
  const table = tableOf(state);
  // Players and time must fit the same game. Decks are never played alone, so their summary values
  // don't count; base games do.
  let list = items.filter(
    (g) => (!isDeck(g.subgames) && fitsTable(g, table)) || (g.subgames ?? []).some((s) => fitsTable(s, table)),
  );

  if (state.keywords.size > 0) {
    const match = state.keywordMode === 'and' ? 'every' : 'some';
    list = list.filter((g) => [...state.keywords][match]((k) => g.kw.includes(k)));
  }

  // A named keyword matches games carrying it or saying the word; other words are phrase searches, all
  // required.
  list = list.filter((g) => parsed.keywords.every((k) => g.kw.includes(k) || mentions(g, KW[k].toLowerCase())));
  for (const q of parsed.phrases) list = list.filter((g) => mentions(g, q));

  return sortItems(list, state.sort, groupIndex);
}

/** Whether a game's name, description, suggester or a game inside it holds the lower-case text. A friend's suggestion is also found by who suggested it. */
function mentions(g: Filterable, q: string): boolean {
  return (
    g.name.toLowerCase().includes(q) ||
    g.desc.toLowerCase().includes(q) ||
    ('suggestedBy' in g && typeof g.suggestedBy === 'string' && g.suggestedBy.toLowerCase().includes(q)) ||
    (g.subgames ?? []).some((s) => s.name.toLowerCase().includes(q))
  );
}

type Table = Pick<Filterable, 'min' | 'max' | 'mins'>;

/** True when every game inside is played with the parent's deck. */
export function isDeck(subs: SubGame[] = []): boolean {
  return subs.length > 0 && subs.every((s) => s.kind === 'card-game');
}

/** Players and time filters, which inner games must pass. */
export interface TableFilter extends Pick<FilterState, 'players' | 'duration'> {
  /** A play time of exactly this many minutes, named in the search; it stands in for `duration`. */
  exactMins?: number;
}

/** The pills' players and time, unless the search names them. */
export function tableOf(state: Pick<FilterState, 'players' | 'duration' | 'search'>): TableFilter {
  const { players, mins } = parseSearch(state.search);
  return { players: players || state.players, duration: mins ? 'all' : state.duration, exactMins: mins || undefined };
}

/** Whether the players and time filters are narrowing anything. */
export function tableFiltered(state: TableFilter): boolean {
  return anyFilterOn(state, ['players', 'duration']) || !!state.exactMins;
}

/**
 * Fits players and time. Duration is a budget, judged by a game's long end. Unknown time (mins 0,
 * e.g. unresolved suggestions) passes every budget.
 */
export function fitsTable(g: Table, state: TableFilter): boolean {
  if (state.exactMins !== undefined) {
    if (g.mins !== state.exactMins) return false;
  } else if (state.duration !== 'all' && g.mins > state.duration) return false;
  return state.players === 0 || (g.min <= state.players && g.max >= state.players);
}

/** The smallest budget a time fits, the pill's filter; none if too long or unknown. */
export function budgetFor(mins: number): TimeBudget | undefined {
  return mins > 0 ? TIME_BUDGETS.find((b) => mins <= b) : undefined;
}

export function filterGames(games: Game[], state: FilterState): Game[] {
  return filterItems(games, state, (g) => GROUP_ORDER.indexOf(g.group));
}

export function filterWishlist(items: WishlistItem[], state: FilterState): WishlistItem[] {
  return filterItems(items, state, (w) => WISHLIST_TYPE_ORDER.indexOf(w.type));
}

/** One heading's worth of a list; `key` is null for the flat, ungrouped list. */
export interface ItemGroup<T, K extends string> {
  key: K | null;
  items: T[];
}

export type GameGroup = ItemGroup<Game, GroupId>;
export type WishlistGroup = ItemGroup<WishlistItem, WishlistType>;

/**
 * Splits into groups in `order`, keeping list order (column sorts apply within), dropping empty
 * ones. Views never group: collection from groupGames (`gameGroups`), wishlist by type; both use
 * GroupedRows.
 */
export function groupItems<T, K extends string>(
  list: T[],
  order: readonly K[],
  keyOf: (item: T) => K,
): ItemGroup<T, K>[] {
  return order
    .map((key) => ({ key, items: list.filter((item) => keyOf(item) === key) }))
    .filter((g) => g.items.length > 0);
}

/**
 * The filtered collection: grouped by game kind under the group sort (even below column sorts),
 * else flat.
 */
export function groupGames(games: Game[], state: FilterState): GameGroup[] {
  return isGrouped(state) ? groupItems(games, GROUP_ORDER, (g) => g.group) : [{ key: null, items: games }];
}

// mins 0 is unknown; time sorts put it last both ways.
const mins = (g: Filterable) => g.mins || Number.MAX_SAFE_INTEGER;
// A deck has no weight: sort by its lightest game ascending, heaviest descending.
const weightOf = (g: Filterable, dir: 1 | -1) => {
  if (g.weight !== undefined) return g.weight;
  const known = (g.subgames ?? []).flatMap((s) => (s.weight === undefined ? [] : [s.weight]));
  if (known.length === 0) return Infinity;
  return dir === 1 ? Math.min(...known) : Math.max(...known);
};
/** By weight, `dir` 1 lightest first, -1 heaviest first; unknown weights last either way. */
const byWeight = (dir: 1 | -1) => (a: Filterable, b: Filterable) => {
  const wa = weightOf(a, dir),
    wb = weightOf(b, dir);
  if (wa === wb) return a.name.localeCompare(b.name);
  if (wa === Infinity) return 1;
  if (wb === Infinity) return -1;
  return (wa - wb) * dir;
};

/** Whether a sort is a column header's rather than one the filter bar offers. */
export function isColumnSort(sort: SortMode): sort is ColumnSort {
  return sort.endsWith('-asc') || sort.endsWith('-desc');
}

// Other bar orders are the Name and Duration column sorts, so arrows show only for columns. 'votes'
// starts A→Z. The wishlist reorders, as counts live outside.
const AS_COLUMN: Record<Exclude<BaseSort, 'group'>, ColumnSort> = {
  az: 'name-asc',
  votes: 'name-asc',
  quick: 'dur-asc',
  long: 'dur-desc',
};

export function sortItems<T extends Filterable>(list: T[], sort: SortMode, groupIndex: (item: T) => number): T[] {
  const order = sort === 'group' || isColumnSort(sort) ? sort : AS_COLUMN[sort];
  if (order === 'name-asc') return [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (order === 'name-desc') return [...list].sort((a, b) => b.name.localeCompare(a.name));
  if (order === 'dur-asc') return [...list].sort((a, b) => mins(a) - mins(b));
  if (order === 'dur-desc') return [...list].sort((a, b) => b.mins - a.mins);
  if (order === 'players-asc') return [...list].sort((a, b) => a.min - b.min || a.max - b.max);
  if (order === 'players-desc') return [...list].sort((a, b) => b.min - a.min || b.max - a.max);
  if (order === 'weight-asc') return [...list].sort(byWeight(1));
  if (order === 'weight-desc') return [...list].sort(byWeight(-1));
  // group
  return [...list].sort((a, b) => {
    const gi = groupIndex(a) - groupIndex(b);
    return gi !== 0 ? gi : a.name.localeCompare(b.name);
  });
}

/** The group sort is active whether chosen directly or as the base under a column sort. */
export function isGrouped(state: FilterState): boolean {
  return state.sort === 'group' || state.baseSort === 'group';
}

// A keyword's label; a key KW doesn't know sorts by itself.
const kwLabel = (k: string): string => (KW as Partial<Record<string, string>>)[k] ?? k;

/** Keywords in the order of their labels, keeping their own type. */
export function sortedKw<K extends string>(kw: readonly K[]): K[] {
  return [...kw].sort((a, b) => kwLabel(a).localeCompare(kwLabel(b)));
}
