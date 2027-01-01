import { useCallback, useMemo, useReducer, useState, type ReactNode } from 'react';
import type { FilterState, Game, ViewMode } from '../data/types';
import { initialFilterState } from '../data/initialFilterState';
import { useIsPhone } from '../hooks/useIsPhone';
import { groupGames, tableOf } from '../utils/filterGames';
import { litKeywords } from '../utils/keywordLit';
import { type PollFilters } from '../utils/poll';
import { filterLabels, lockedState, narrowPoll } from '../utils/pollView';
import { filterReducer, type FilterAction } from './filterReducer';
import {
  FilterDispatchContext,
  FilterLayoutContext,
  FilterResultsContext,
  ItemFilterContext,
} from './filterContextValue';
import { LockedFiltersContext, PollVoteContext, type PollVoteFor } from './pollContext';

/** The viewer's own filters on a poll, to start: nothing narrowed, in the order of the votes. */
const unfiltered: FilterState = { ...initialFilterState, sort: 'votes', baseSort: 'votes' };

/**
 * The collection's filters and views over a poll's games. The filters it was made with are set and locked. Anyone can
 * narrow further, which never touches the home page's filters.
 */
export default function PollViewProvider({
  games,
  filters,
  votes,
  vote,
  children,
}: {
  games: Game[];
  filters: PollFilters | null | undefined;
  /** Each game's votes as they stand, by its slug. */
  votes: ReadonlyMap<string, number>;
  vote: PollVoteFor;
  children: ReactNode;
}) {
  const isPhone = useIsPhone();
  // Keyed by content: every tick brings a new answer, and new lit keywords would close an open "+N".
  const key = JSON.stringify(filters ?? null);
  const { fixed, locked } = useMemo(() => {
    const parsed = JSON.parse(key) as PollFilters | null;
    const state = lockedState(parsed);
    const exactMins = parsed?.exactMins ?? 0;
    return {
      fixed: state,
      locked: {
        players: state.players > 0,
        duration: state.duration !== 'all' || exactMins > 0,
        exactMins,
        keywords: state.keywords,
        labels: filterLabels(parsed),
      },
    };
  }, [key]);
  // Rows on a phone and cards wider, until one is picked.
  const [picked, setPicked] = useState<ViewMode | null>(null);
  const [own, send] = useReducer(filterReducer, unfiltered);
  const view = picked ?? (isPhone ? 'list' : 'grid');

  const dispatch = useCallback(
    (action: FilterAction) => {
      if (action.type === 'SET_VIEW') setPicked(action.payload);
      // There is no wishlist here, and a locked filter stays as it is.
      else if (action.type === 'SET_COLLECTION') return;
      else if (action.type === 'SET_PLAYERS' && locked.players) return;
      else if (action.type === 'SET_DURATION' && locked.duration) return;
      else if (action.type === 'TOGGLE_KEYWORD' && locked.keywords.has(action.payload)) return;
      else send(action);
    },
    [locked],
  );

  // What the bar shows: the viewer's filters, with the poll's set among them.
  const state = useMemo<FilterState>(
    () => ({
      ...own,
      view,
      players: locked.players ? fixed.players : own.players,
      duration: locked.duration ? fixed.duration : own.duration,
      keywords: new Set([...locked.keywords, ...own.keywords]),
    }),
    [own, view, fixed, locked],
  );
  const results = useMemo(() => {
    const filteredGames = narrowPoll(games, own, fixed, votes);
    return { state, filteredGames, gameGroups: groupGames(filteredGames, state) };
  }, [games, own, fixed, state, votes]);
  const layout = useMemo(() => ({ collection: 'own' as const, view }), [view]);
  const item = useMemo(
    () => ({
      ...tableOf({ ...state, search: `${own.search} ${fixed.search}`.trim() }),
      lit: litKeywords(state),
    }),
    [state, own.search, fixed],
  );

  return (
    <FilterDispatchContext.Provider value={dispatch}>
      <FilterResultsContext.Provider value={results}>
        <FilterLayoutContext.Provider value={layout}>
          <ItemFilterContext.Provider value={item}>
            <LockedFiltersContext.Provider value={locked}>
              <PollVoteContext.Provider value={vote}>{children}</PollVoteContext.Provider>
            </LockedFiltersContext.Provider>
          </ItemFilterContext.Provider>
        </FilterLayoutContext.Provider>
      </FilterResultsContext.Provider>
    </FilterDispatchContext.Provider>
  );
}
