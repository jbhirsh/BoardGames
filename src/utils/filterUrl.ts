import type {
  BaseSort,
  CollectionMode,
  DurationFilter,
  FilterState,
  KeywordId,
  KeywordMode,
  TimeBudget,
  ViewMode,
} from '../data/types';
import { KW, TIME_BUDGETS } from '../data/keywords';
import { initialFilterState } from '../data/initialFilterState';
import { filterOn, sortAllowed } from './filterState';

// Links from before the duration filter became a time budget name a bucket
// (d=quick|medium|long). Each opens the budget that still shows its games;
// "long" (60+ min) had no upper end, so it opens with no time filter.
const LEGACY_DURATIONS: Record<string, DurationFilter> = { quick: 15, medium: 60, long: 'all' };
/**
 * Every value of `K`, from an object naming each one by itself: one left
 * out fails to typecheck, so a value added to the type and forgotten here
 * can't slip into links unread.
 */
function every<K extends string>(all: { [V in K]: V }): K[] {
  return Object.values(all) as K[];
}

const KEYWORD_MODES = every<Exclude<KeywordMode, 'or'>>({ and: 'and' });
const VIEWS = every<Exclude<ViewMode, 'list'>>({ grid: 'grid' });
const COLLECTIONS = every<Exclude<CollectionMode, 'own'>>({ want: 'want' });
// Column sorts are a passing look at the list and never go in a link.
const SORTS = every<BaseSort>({ az: 'az', group: 'group', quick: 'quick', long: 'long', votes: 'votes' });

const VALID_KEYWORDS = new Set(Object.keys(KW) as KeywordId[]);
const MAX_PLAYERS = 99;

export function filterToSearchParams(state: FilterState): URLSearchParams {
  // Each value is written only when it differs from the one a bare URL
  // reads as (initialFilterState), so the shortest link opens the same view.
  const params = new URLSearchParams();
  const initial = initialFilterState;
  if (filterOn(state, 'duration')) params.set('d', String(state.duration));
  if (filterOn(state, 'players')) params.set('p', String(state.players));
  if (filterOn(state, 'keywords')) {
    params.set('k', [...state.keywords].sort().join(','));
  }
  if (state.keywordMode !== initial.keywordMode) params.set('m', state.keywordMode);
  if (filterOn(state, 'search')) params.set('q', state.search);
  if (state.baseSort !== initial.baseSort) params.set('s', state.baseSort);
  if (state.view !== initial.view) params.set('v', state.view);
  if (state.collection !== initial.collection) params.set('c', state.collection);
  return params;
}

function parseDuration(d: string | null): DurationFilter {
  // A missing `d` reads as 0 minutes, no budget, as an empty one does.
  const key = d ?? '';
  if (Object.hasOwn(LEGACY_DURATIONS, key)) return LEGACY_DURATIONS[key];
  const mins = Number(key);
  return TIME_BUDGETS.includes(mins as TimeBudget) ? (mins as TimeBudget) : initialFilterState.duration;
}

export function searchParamsToFilter(params: URLSearchParams): FilterState {
  const duration = parseDuration(params.get('d'));

  const p = params.get('p');
  const players = (() => {
    const n = Number(p);
    return Number.isInteger(n) && n >= 1 && n <= MAX_PLAYERS ? n : initialFilterState.players;
  })();

  const keywords = new Set<KeywordId>();
  const k = params.get('k');
  if (k) {
    for (const raw of k.split(',')) {
      const kw = raw.trim() as KeywordId;
      if (VALID_KEYWORDS.has(kw)) keywords.add(kw);
    }
  }

  const m = params.get('m');
  const keywordMode: KeywordMode =
    m && (KEYWORD_MODES as readonly string[]).includes(m) ? (m as KeywordMode) : initialFilterState.keywordMode;

  const search = params.get('q') ?? initialFilterState.search;

  const s = params.get('s');
  const parsedSort: BaseSort =
    s && (SORTS as readonly string[]).includes(s) ? (s as BaseSort) : initialFilterState.baseSort;

  const v = params.get('v');
  const view: ViewMode = v && (VIEWS as readonly string[]).includes(v) ? (v as ViewMode) : initialFilterState.view;

  const c = params.get('c');
  const collection: CollectionMode =
    c && (COLLECTIONS as readonly string[]).includes(c) ? (c as CollectionMode) : initialFilterState.collection;
  const sort = sortAllowed(parsedSort, collection) ? parsedSort : initialFilterState.baseSort;

  return {
    duration,
    players,
    keywords,
    keywordMode,
    search,
    sort,
    baseSort: sort,
    view,
    collection,
  };
}

// `origin` is the page's (window.location.origin), passed in by the caller
// so this stays free of the browser globals.
export function buildShareUrl(state: FilterState, origin: string): string {
  const query = filterToSearchParams(state).toString();
  return query ? `${origin}/?${query}` : `${origin}/`;
}
