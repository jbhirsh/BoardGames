import type { FilterState, KeywordId } from '../data/types';
import { KW } from '../data/keywords';
import { parseSearch } from './searchQuery';

/** A keyword pill lights when it is selected, or when the search text names it. */
function isKeywordLit(state: FilterState, kw: KeywordId): boolean {
  return state.keywords.has(kw) || (!!state.search && KW[kw].toLowerCase().includes(state.search.toLowerCase().trim()));
}

const KEYWORD_IDS = Object.keys(KW) as KeywordId[];

/** All lit keywords, so cards check one set. */
export function litKeywords(state: FilterState): Set<KeywordId> {
  const named = parseSearch(state.search).keywords;
  return new Set(KEYWORD_IDS.filter((kw) => isKeywordLit(state, kw) || named.includes(kw)));
}
