// What the reader's search found, and what its results bar says.
import type { Match } from '../utils/pdfSearch';
import { present } from '../../shared/must.ts';

export interface Hit {
  page: number;
  match: Match;
}

/** The last search's matches, and whether the rulebook had no text to search. */
export interface SearchResult {
  hits: Hit[];
  scanned: boolean;
}

/** What the results bar says. */
export function searchStatus({
  searching,
  result,
  searched,
  active,
  current,
  missing,
  noted,
}: {
  searching: boolean;
  result: SearchResult | null;
  searched: string;
  active: Hit | null;
  current: number;
  missing: number | null;
  noted: string;
}): string {
  if (searching) return 'Searching…';
  if (result?.scanned)
    return 'This rulebook is a scanned image, so its text can’t be searched. Try asking the rules assistant.';
  if (result && result.hits.length === 0) return `No matches for “${searched}”.`;
  if (active) return `${current + 1} of ${present(result).hits.length} · page ${active.page}`;
  return missing !== null ? noted : '';
}
