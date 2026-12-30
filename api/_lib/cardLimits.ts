// The most each part of a drafted card holds (cardDraft.ts), and the checks against those limits.

import { CARD_BOUNDS } from '../../shared/cards.ts';
import { QUOTE_CHARS_MAX } from './cardSentences.ts';

/**
 * Sonnet 5.6 (#646): Haiku skipped rules a review showed it. On the longest rulebook, its
 * how-to-play ran past the token limit.
 */
export const CARD_MODEL = 'claude-sonnet-5-6';
/**
 * One deadline for all requests, retry included: `generateGameCards`' 270 s less 30 s for quote
 * checks and 10 s database. A request with no time left fails; a review keeps its draft.
 */
export const CARD_TIMEOUT_MS = 230_000;
// Room for Sonnet's thinking (it counts toward the limit) and the part as JSON.
export const CARD_MAX_TOKENS = 16_000;

export const LINES_MAX = 80;
export const RULES_MAX = 40;
export const HOWTO_MAX = 80;
export const CATEGORIES_MAX = 30;
export const KINDS_MAX = 12;
export const CATEGORY_NAMES_MAX = 8;
export const HAND_INPUTS_MAX = 8;
export const HAND_RULES_MAX = 20;
export const HAND_COUNTERS_MAX = 4;
export const TEXT_MAX = 240;
// A line may lay out a list under its first sentence (steps, a table of labels), so it runs longer.
export const LINE_MAX = 400;
export const PHASE_MAX = 40;
export const LABEL_MAX = 40;
export const TEAM_NAME_MAX = 40;
export const QUOTE_MAX = QUOTE_CHARS_MAX;
export const COUNT_MAX = CARD_BOUNDS.countsMax;

/** Whether `n` is a whole number from `min` to the greatest a card holds. */
export const inRange = (n: number, min: number) => n >= min && n <= CARD_BOUNDS.intMax;

/** Why `n` is out of range: `low` below the least, or "more than" the greatest. */
export const rangeProblem = (n: number, min: number, low: string, high: string): string | null =>
  inRange(n, min) ? null : n < min ? low : `${high} more than ${CARD_BOUNDS.intMax}`;

/** Why a line past the limit goes: the first `max` stay, keeping the part. */
export const pastLimit = (max: number) => `it is past the card's ${max} lines`;
