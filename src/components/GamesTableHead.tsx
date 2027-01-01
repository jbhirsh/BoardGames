import type { ReactNode } from 'react';
import type { SortColumn } from '../data/types';
import { useFilter } from '../context/useFilter';
import { usePollVote } from '../context/pollContext';
import { headCellClass } from './tableClasses';

/** Columns the shared header renders on its own; a list's `extra` adds to it. */
export const TABLE_COLUMNS = 6;
/** The collection's columns: the shared ones and its difficulty column. */
export const COLLECTION_COLUMNS = TABLE_COLUMNS + 1;

/**
 * Shared list headers: sortable name, players, duration; `difficulty` and
 * `extra` add columns. On a poll the last column holds the ticks, and sorts by votes.
 */
export default function GamesTableHead({ extra, difficulty = false }: { extra?: ReactNode; difficulty?: boolean }) {
  const { state, dispatch } = useFilter();
  const onPoll = usePollVote() !== null;

  function thClass(col: SortColumn, base: string) {
    const classes = [base, 'sortable', headCellClass, 'cursor-pointer select-none hover:bg-bg3 hover:text-dark'];
    if (state.sort === col + '-asc') classes.push('sort-asc');
    if (state.sort === col + '-desc') classes.push('sort-desc');
    return classes.join(' ');
  }
  const sorted = (col: SortColumn) => state.sort === col + '-asc' || state.sort === col + '-desc';

  function sortIcon(col: SortColumn) {
    if (state.sort === col + '-desc') return '▼';
    return '▲';
  }

  const sortable = (col: SortColumn, label: string, base: string) => (
    <th className={thClass(col, base)} onClick={() => dispatch({ type: 'SET_COLUMN_SORT', payload: col })}>
      {label}
      {sorted(col) && (
        <>
          {' '}
          <span className="ml-0.75 inline-block text-[12px] text-blue opacity-100">{sortIcon(col)}</span>
        </>
      )}
    </th>
  );

  // Most votes first, then the other way round.
  const voteOrder = state.sort === 'votes' ? 'desc' : state.sort === 'votes-asc' ? 'asc' : null;
  const votesHead = (
    <th
      className={`sortable ${headCellClass} w-[1%] cursor-pointer select-none hover:bg-bg3 hover:text-dark ${voteOrder ? `sort-${voteOrder}` : ''}`}
      onClick={() =>
        dispatch(
          voteOrder === 'desc' ? { type: 'SET_COLUMN_SORT', payload: 'votes' } : { type: 'SET_SORT', payload: 'votes' },
        )
      }
    >
      Votes
      {voteOrder && (
        <>
          {' '}
          <span className="ml-0.75 inline-block text-[12px] text-blue opacity-100">
            {voteOrder === 'desc' ? '▼' : '▲'}
          </span>
        </>
      )}
    </th>
  );

  return (
    <thead>
      <tr>
        {sortable('name', 'Name', 'xl:w-64 min-[1250px]:w-72')}
        {sortable('players', 'Players', 'hidden lg:table-cell lg:max-xl:w-18')}
        {sortable('dur', 'Duration', 'w-[1%] sm:w-26 xl:w-auto')}
        {difficulty && sortable('weight', 'Level', 'hidden 2xl:table-cell')}
        <th className={`${headCellClass} hidden xl:table-cell xl:min-w-36 2xl:min-w-40`}>Description</th>
        <th className={`${headCellClass} hidden sm:table-cell sm:min-w-40 xl:min-w-44 2xl:min-w-65`}>Keywords</th>
        {extra}
        {onPoll ? (
          votesHead
        ) : (
          <th className={`${headCellClass} w-[1%] sm:w-13 xl:w-[1%]`}>
            <span className="sr-only">Actions</span>
          </th>
        )}
      </tr>
    </thead>
  );
}
