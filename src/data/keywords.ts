import type {
  BaseSort,
  DurationCategory,
  DurationFilter,
  GroupId,
  KeywordId,
  TimeBudget,
  WishlistSection,
  WishlistType,
} from './types';

export const KW: Record<KeywordId, string> = {
  social: 'Social',
  bluffing: 'Bluffing',
  deduction: 'Deduction',
  strategy: 'Strategy',
  negotiation: 'Negotiation',
  abstract: 'Abstract',
  'deck-building': 'Deck-Building',
  cooperative: 'Cooperative',
  team: 'Team',
  party: 'Party',
  adult: 'Adult',
  active: 'Physical',
  creative: 'Creative',
  'card-game': 'Card Game',
  word: 'Word',
  family: 'Family',
  classic: 'Classic',
  thematic: 'Thematic',
  portable: 'Portable',
  'quick-play': 'Quick Play',
};

/**
 * The keywords as the owner's Keywords sheet groups them: by what each says
 * about the game, each keyword in exactly one group (keywords.test.ts holds
 * that), the groups and the keywords in them in the order the sheet shows.
 */
export const KEYWORD_GROUPS: readonly { title: string; ids: readonly KeywordId[] }[] = [
  {
    title: 'How it plays',
    ids: ['strategy', 'deduction', 'bluffing', 'negotiation', 'cooperative', 'social', 'creative', 'active'],
  },
  { title: 'Kind of game', ids: ['card-game', 'deck-building', 'word', 'abstract', 'thematic', 'classic'] },
  { title: 'Good for', ids: ['party', 'family', 'team', 'adult', 'quick-play', 'portable'] },
];

export const GROUPS: Record<GroupId, string> = {
  social: 'Social Deduction',
  word: 'Word & Clue',
  party: 'Party & Active',
  strat: 'Strategy',
  coop: 'Cooperative',
};

/** The groups in the order their headings take, which is GROUPS' own. */
export const GROUP_ORDER = Object.keys(GROUPS) as GroupId[];

export const WISHLIST_TYPES: Record<WishlistType, string> = {
  'two-player': 'Two-Player',
  coop: 'Cooperative',
  strategy: 'Strategy',
  heavy: 'Heavy Strategy',
  party: 'Party & Card',
  suggested: 'Suggested by friends',
};

/** The sections the owner can file a game under: every wishlist type but the friends' one. */
export const WISHLIST_SECTIONS: WishlistSection[] = ['party', 'strategy', 'coop', 'two-player', 'heavy'];

/** The wishlist's headings in order: the sections, then the friends' suggestions. */
export const WISHLIST_TYPE_ORDER: WishlistType[] = [...WISHLIST_SECTIONS, 'suggested'];

/** The time budgets the duration filter offers, in minutes. */
export const TIME_BUDGETS: readonly TimeBudget[] = [15, 30, 60];

/** The duration filter's pill: "Duration" until a budget is picked. */
export const DUR_LABELS: Record<DurationFilter, string> = {
  all: 'Duration',
  15: 'Up to 15 min',
  30: 'Up to 30 min',
  60: 'Up to 60 min',
};

export const DUR_PILL_LABELS: Record<DurationCategory, string> = {
  quick: 'Quick',
  medium: 'Medium',
  long: 'Long',
};

export const PLAYER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** "1 player", "4 players". */
export function playersLabel(n: number): string {
  return n === 1 ? '1 player' : `${n} players`;
}

/** The sorts the filter bar offers; the list view's column sorts are its own. */
export const SORT_OPTIONS: { value: BaseSort; label: string }[] = [
  { value: 'group', label: 'Group by Type' },
  { value: 'az', label: 'A\u2192Z' },
  { value: 'quick', label: 'Quickest First' },
  { value: 'long', label: 'Longest First' },
  { value: 'votes', label: 'Most votes' },
];
