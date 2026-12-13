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
  'deck-building': 'Decks',
  cooperative: 'Cooperative',
  team: 'Team',
  party: 'Party',
  adult: 'Adult',
  active: 'Active',
  creative: 'Creative',
  'card-game': 'Cards',
  word: 'Word',
  family: 'Family',
  classic: 'Classic',
  thematic: 'Thematic',
  'hidden-roles': 'Hidden Roles',
  'quick-play': 'Quick',
};

/** One short line saying what each keyword means, shown in a tip on its filter tile. */
export const KW_HINT: Record<KeywordId, string> = {
  social: 'Played by talking',
  bluffing: 'Lie, and spot the liar',
  deduction: 'Work out the hidden answer',
  strategy: 'Think several moves ahead',
  negotiation: 'Make deals and trades',
  abstract: 'Pure strategy, no story',
  'deck-building': 'Build your deck as you play',
  cooperative: 'Win or lose together',
  team: 'Pairs or teams',
  party: 'Big, loud groups',
  adult: 'Grown-ups only',
  active: 'Get up and move',
  creative: 'Draw, build or invent',
  'card-game': 'Mostly played with cards',
  word: 'Words and letters',
  family: 'Fine for all ages',
  classic: 'A long-time favorite',
  thematic: 'A story-driven world',
  'hidden-roles': 'Secret identities',
  'quick-play': 'Wraps up fast',
};

/**
 * The keywords in the labelled groups every picker and filter shows them in:
 * each keyword is in exactly one (a test holds that). The order is the order
 * on screen: each group's keywords alphabetically by what they say (a test holds that).
 */
export const KEYWORD_GROUPS: readonly { id: 'how' | 'kind' | 'who'; title: string; keywords: readonly KeywordId[] }[] =
  [
    {
      id: 'how',
      title: 'Play style',
      keywords: [
        'active',
        'bluffing',
        'cooperative',
        'creative',
        'deduction',
        'hidden-roles',
        'negotiation',
        'quick-play',
        'strategy',
      ],
    },
    {
      id: 'kind',
      title: 'Game type',
      keywords: ['abstract', 'card-game', 'classic', 'deck-building', 'social', 'thematic', 'word'],
    },
    { id: 'who', title: 'Good for', keywords: ['adult', 'family', 'party', 'team'] },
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
  60: 'Up to 1 hr',
};

export const DUR_PILL_LABELS: Record<DurationCategory, string> = {
  quick: 'Quick',
  medium: 'Medium',
  long: 'Long',
};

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
