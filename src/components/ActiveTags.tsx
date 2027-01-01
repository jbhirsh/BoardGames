import { useFilter } from '../context/useFilter';
import { DUR_LABELS, KW, playersLabel } from '../data/keywords';
import type { KeywordId } from '../data/types';
import { buildShareUrl } from '../utils/filterUrl';
import { useCopyLink } from '../hooks/useCopyLink';
import { anyFilterOn, FILTER_FIELDS, filterOn } from '../utils/filterState';
import { useLockedFilters, usePollVote } from '../context/pollContext';

/** An active filter, which a click turns off; the `atag` hook is the tests'. */
const tagClass =
  'atag inline-flex cursor-pointer items-center gap-1.25 rounded-[20px] border border-blue-tint/20 bg-blue-bg px-3 py-1 text-[12px] leading-3.5 font-medium text-blue select-none [transition:background_0.15s,border-color_0.15s] hover:border-blue-tint/40 hover:underline hover:underline-offset-2';

/** A poll's own filter: set when it was made, so nothing turns it off. */
const lockedClass =
  'inline-flex items-center rounded-[20px] border border-border bg-surface px-3 py-1 text-[12px] leading-3.5 font-medium text-text2';

export default function ActiveTags() {
  const { state, dispatch } = useFilter();
  const { copied, copy } = useCopyLink();
  const locked = useLockedFilters();
  // The share link is the home page's, which a poll's filters are not.
  const onPoll = usePollVote() !== null;

  // The viewer's own filters: the locked ones are listed apart.
  const own = { ...state, keywords: new Set([...state.keywords].filter((k) => !locked.keywords.has(k))) };
  const hasDuration = !locked.duration && filterOn(state, 'duration');
  const hasPlayers = !locked.players && filterOn(state, 'players');
  const hasSearch = filterOn(state, 'search');
  const hasAny =
    hasDuration ||
    hasPlayers ||
    anyFilterOn(
      own,
      FILTER_FIELDS.filter((f) => f === 'keywords' || f === 'search'),
    );
  const shows = hasAny || locked.labels.length > 0;

  return (
    <div className={`atags border-b border-border bg-bg2 py-2 ${shows ? 'show block' : 'hidden'}`}>
      {/* The strip spans the page; tags align to the filter bar's column. */}
      <div className="mx-auto flex w-full max-w-340 flex-wrap items-center gap-2 px-gutter">
        {locked.labels.length > 0 && (
          <>
            <span className="text-[12px] text-text3">Set for this poll</span>
            <ul aria-label="Filters this poll was made with" className="contents">
              {locked.labels.map((label) => (
                <li key={label} className={lockedClass}>
                  {label}
                </li>
              ))}
            </ul>
          </>
        )}
        {hasDuration && (
          <button className={tagClass} onClick={() => dispatch({ type: 'SET_DURATION', payload: 'all' })}>
            {DUR_LABELS[state.duration]} {'\u2715'}
          </button>
        )}
        {hasPlayers && (
          <button className={tagClass} onClick={() => dispatch({ type: 'SET_PLAYERS', payload: 0 })}>
            {playersLabel(state.players)} {'\u2715'}
          </button>
        )}
        {[...own.keywords].map((kw: KeywordId) => (
          <button key={kw} className={tagClass} onClick={() => dispatch({ type: 'TOGGLE_KEYWORD', payload: kw })}>
            {KW[kw]} {'\u2715'}
          </button>
        ))}
        {hasSearch && (
          <button className={tagClass} onClick={() => dispatch({ type: 'SET_SEARCH', payload: '' })}>
            &quot;{state.search}&quot; {'\u2715'}
          </button>
        )}
        {hasAny && !onPoll && (
          <button
            type="button"
            className="ml-auto cursor-pointer px-2 py-1 text-[12px] font-medium text-blue [transition:color_0.15s] hover:text-dark"
            onClick={() => void copy(buildShareUrl(state, window.location.origin))}
          >
            {copied ? 'Copied!' : 'Share link'}
          </button>
        )}
        {hasAny && (
          <button
            type="button"
            className={`cursor-pointer px-2 py-1 text-[12px] font-medium text-text3 ${onPoll ? 'ml-auto' : ''} [transition:color_0.15s] hover:text-text`}
            onClick={() => dispatch({ type: 'CLEAR_ALL' })}
          >
            Clear all
          </button>
        )}
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {copied ? 'Link copied to clipboard' : ''}
        </span>
      </div>
    </div>
  );
}
