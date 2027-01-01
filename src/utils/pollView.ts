import type { FilterState, Game, KeywordId } from '../data/types';
import { DUR_LABELS, GROUP_ORDER, KW, playersLabel, TIME_BUDGETS } from '../data/keywords';
import { initialFilterState } from '../data/initialFilterState';
import { filterGames, sortItems, tableOf } from './filterGames';
import { isAddition } from './isAddition';
import type { PollFilters } from './poll';

// A poll page's filters (#291): those it was made with, and the viewer's own within them. Apart from poll.ts, whose
// parts every visit loads. Pure.

const isKeyword = (k: string): k is KeywordId => k in KW;

/** The filters a poll was made with, as a filter state: what its page holds fixed. */
export function lockedState(filters: PollFilters | null | undefined): FilterState {
  return {
    ...initialFilterState,
    players: filters?.players ?? 0,
    duration: TIME_BUDGETS.find((b) => b === filters?.maxMins) ?? 'all',
    keywords: new Set(filters?.keywords.filter(isKeyword)),
    // An exact time is only ever read from the search (tableOf).
    search: filters?.exactMins ? `${filters.exactMins} min` : '',
  };
}

/** What the locked filters say, one label each; none for a poll of everything. */
export function filterLabels(filters: PollFilters | null | undefined): string[] {
  if (!filters) return [];
  const state = lockedState(filters);
  return [
    ...(filters.players ? [playersLabel(filters.players)] : []),
    ...(state.duration === 'all' ? [] : [DUR_LABELS[state.duration]]),
    ...(filters.exactMins ? [`${filters.exactMins} min`] : []),
    ...[...state.keywords].map((k) => KW[k]),
    ...(filters.search ? [`"${filters.search}"`] : []),
  ];
}

/**
 * A poll's games under the viewer's own filters. The locked filters chose them, so aren't applied again. A deck
 * still needs one game that suits both. The votes sort counts `votes`, by slug.
 */
export function narrowPoll(
  games: readonly Game[],
  own: FilterState,
  locked: FilterState,
  votes: ReadonlyMap<string, number> = new Map(),
): Game[] {
  const table = tableOf(own);
  const both =
    table.players > 0 || table.duration !== 'all' || table.exactMins !== undefined
      ? {
          ...own,
          players: own.players || locked.players,
          duration: own.duration === 'all' ? locked.duration : own.duration,
        }
      : own;
  const shelf = games.filter((g) => !isAddition(g));
  const added = games.filter(isAddition);
  const kept = new Set([...filterGames(shelf, both), ...filterGames(added, own)]);
  const list = games.filter((g) => kept.has(g));
  // The sort menu's is most first. The table's Votes heading turns it round.
  const way = own.sort === 'votes' ? -1 : own.sort === 'votes-asc' ? 1 : 0;
  if (way === 0) return sortItems(list, own.sort, (g) => GROUP_ORDER.indexOf(g.group));
  const count = (g: Game) => votes.get(g.slug) ?? 0;
  return list.sort((a, b) => way * (count(a) - count(b)));
}
