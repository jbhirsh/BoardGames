import { useReducer, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { filterReducer } from './filterReducer';
import { filterGames, groupGames, tableOf } from '../utils/filterGames';
import { litKeywords } from '../utils/keywordLit';
import {
  FilterDispatchContext,
  FilterLayoutContext,
  FilterResultsContext,
  ItemFilterContext,
} from './filterContextValue';
import { searchParamsToFilter } from '../utils/filterUrl';
import { useFilterUrlSync } from './useFilterUrlSync';
import { useGames } from './useGames';

/**
 * The same set while members match, so most search keystrokes redraw nothing. State adjusted during
 * render, React's pattern.
 */
function useSameSet<T>(next: Set<T>): ReadonlySet<T> {
  const [held, setHeld] = useState(next);
  const same = held.size === next.size && [...next].every((k) => held.has(k));
  if (!same) setHeld(next);
  return same ? held : next;
}

/** Requires a React Router context. Do not mix dispatch + navigate() — dispatch wins and the navigate's params are dropped. */
export function FilterProvider({ children }: { children: ReactNode }) {
  const location = useLocation();

  const [state, dispatch] = useReducer(filterReducer, location.search, (search) =>
    searchParamsToFilter(new URLSearchParams(search)),
  );

  useFilterUrlSync(state, dispatch);

  // The collection with BoardGameGeek's weights, so the difficulty sort and
  // filter see them once the games query answers.
  const { collection: games } = useGames();
  const filteredGames = useMemo(() => filterGames(games, state), [games, state]);
  const gameGroups = useMemo(() => groupGames(filteredGames, state), [filteredGames, state]);
  const results = useMemo(() => ({ state, filteredGames, gameGroups }), [state, filteredGames, gameGroups]);

  const { collection, view } = state;
  const lit = useSameSet(litKeywords(state));
  const { players, duration, exactMins } = tableOf(state);
  const item = useMemo(() => ({ players, duration, exactMins, lit }), [players, duration, exactMins, lit]);
  const layout = useMemo(() => ({ collection, view }), [collection, view]);

  return (
    <FilterDispatchContext.Provider value={dispatch}>
      <FilterResultsContext.Provider value={results}>
        <FilterLayoutContext.Provider value={layout}>
          <ItemFilterContext.Provider value={item}>{children}</ItemFilterContext.Provider>
        </FilterLayoutContext.Provider>
      </FilterResultsContext.Provider>
    </FilterDispatchContext.Provider>
  );
}
