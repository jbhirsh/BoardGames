import { createContext, useContext, type ReactNode } from 'react';
import type { KeywordId } from '../data/types';

/**
 * On a poll's page, the tick for a game by its slug; null everywhere else. Cards and rows draw it where Play would be,
 * and drop what a poll has none of: History and Play.
 */
export type PollVoteFor = (slug: string, wide?: boolean) => ReactNode;

export const PollVoteContext = createContext<PollVoteFor | null>(null);

export const usePollVote = (): PollVoteFor | null => useContext(PollVoteContext);

/** The filters a poll was made with, which the filter bar shows set and nobody can change there. */
export interface LockedFilters {
  players: boolean;
  /** A time budget, or an exact time typed in the search. */
  duration: boolean;
  /** The exact time, or 0. */
  exactMins: number;
  keywords: ReadonlySet<KeywordId>;
  /** What each says, one label apiece. */
  labels: string[];
}

const NOTHING: LockedFilters = { players: false, duration: false, exactMins: 0, keywords: new Set(), labels: [] };

export const LockedFiltersContext = createContext<LockedFilters>(NOTHING);

/** Nothing is locked off a poll's page. */
export const useLockedFilters = (): LockedFilters => useContext(LockedFiltersContext);
