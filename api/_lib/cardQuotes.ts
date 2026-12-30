// Holding a drafted line to its rulebook (cardDraft.ts): its quotes found on their pages, its figures in them.

import { CARD_BOUNDS } from '../../shared/cards.ts';
import { figuresOfText, missingFigure } from './cardNumbers.ts';
import { pageChunks } from './cardSentences.ts';
import { SOURCES_MAX } from './cardSources.ts';
import { textProblem } from './cardText.ts';
import { type SetupText, type Source } from './cardBodies.ts';
import { COUNT_MAX, LINE_MAX, QUOTE_MAX, TEXT_MAX } from './cardLimits.ts';

// ---------------------------------------------------------------------------
// The quotes.

/**
 * Words and numbers only, lower case: what two readings of a page share
 * whatever the line breaks, quotes and dashes.
 */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A book's pages as padded plain text, two readings each (line-end hyphens kept or joined). */
export function pagesOf(text: string): Map<number, string[]> {
  const pages = new Map<number, string[]>();
  for (const [n, chunk] of pageChunks(text)) {
    const joined = chunk.replace(/(\p{L})-[ \t]*\r?\n[ \t]*(?=\p{L})/gu, '$1');
    const reads = [` ${plain(chunk)} `, ` ${plain(joined)} `];
    pages.set(n, [...(pages.get(n) ?? []), ...reads]);
  }
  return pages;
}

/** Columns extract line by line, breaking sentences into runs around other words. */
const RUN_MIN_WORDS = 2;
const RUNS_MAX = 3;
const SPAN_TIMES = 4;

/**
 * Whether `quote` is on a two-column page: its words in order, as unbroken runs of two or
 * more, close together. Rewording fails.
 */
function interleaved(read: string, quote: string): boolean {
  const page = read.trim().split(' ');
  const words = quote.split(' ');
  let from = 0;
  let at = 0;
  let runs = 0;
  let first = -1;
  while (at < words.length) {
    let best = 0;
    let where = -1;
    for (let j = from; j < page.length; j++) {
      let len = 0;
      while (at + len < words.length && page[j + len] === words[at + len]) len++;
      if (len > best) {
        best = len;
        where = j;
      }
    }
    if (best < RUN_MIN_WORDS) return false;
    if (first < 0) first = where;
    runs++;
    at += best;
    from = where + best;
  }
  return runs <= RUNS_MAX && from - first <= words.length * SPAN_TIMES;
}

const readHolds = (read: string, words: string): boolean => read.includes(` ${words} `) || interleaved(read, words);

/** Whether `words` run over the break between two pages' reads: on the two together, and on neither alone. */
function across(read: string, next: string, words: string): boolean {
  const start = read.trimEnd();
  return (
    !readHolds(read, words) &&
    !readHolds(next, words) &&
    // The second reading closes up a word the break hyphenated.
    (readHolds(`${start}${next}`, words) || readHolds(`${start}${next.trimStart()}`, words))
  );
}

/** Why `quote` of `at` isn't a stretch of the page it cites, or null when it is. */
export function sourceProblem(books: readonly Map<number, string[]>[], at: Source): string | null {
  const quote = at.quote.trim();
  if (quote.length > QUOTE_MAX) return `its quote is longer than ${QUOTE_MAX} characters`;
  const words = plain(quote);
  if (words === '') return 'its cited sentences are not on that page, or the first is over 300 characters';
  const pages = books[at.book - 1];
  if (!pages) return `there is no rulebook ${at.book}`;
  const page = pages.get(at.page);
  if (!page) return `rulebook ${at.book} has no page ${at.page}`;
  if (at.endPage !== undefined) {
    const next = pages.get(at.endPage);
    if (!next) return `rulebook ${at.book} has no page ${at.endPage}`;
    return page.some((read) => next.some((following) => across(read, following, words)))
      ? null
      : `its quote is not across pages ${at.page} and ${at.endPage} of rulebook ${at.book}`;
  }
  return page.some((read) => readHolds(read, words))
    ? null
    : `its quote is not on page ${at.page} of rulebook ${at.book}`;
}

// ---------------------------------------------------------------------------
// The checks.

/** The text of a card, or why it is refused; `max` counts characters. */
export const textOf = (text: string, what: string, max = TEXT_MAX) => {
  const trimmed = text.trim();
  return { trimmed, problem: textProblem(trimmed, what, max) };
};

/** A line's text, its own lines trimmed and blanks dropped, as drawn. */
const tidyLines = (text: string): string =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .join('\n');

/** A tidied line without step numbers ("1. "), which are no rule figure. */
const withoutStepNumbers = (text: string): string => text.replace(/^\d{1,2}[.)] /gm, '');

/** `{5}` in a setup line as `{ n: '5' }` segments between its plain text. */
export function setupText(text: string): SetupText {
  // The capture group puts each `{ }` token at an odd place of the split.
  return text
    .split(/(\{[^{}]+\})/)
    .flatMap((part, i): SetupText => (i % 2 === 1 ? [{ n: part.slice(1, -1).trim() }] : part === '' ? [] : [part]));
}

/** Why setup segments can't be stored (empty or long `{ }`, too many pieces), or null. */
export function setupTextProblem(text: SetupText): string | null {
  if (text.length > CARD_BOUNDS.segmentsMax) return 'it has too many pieces';
  const token = text.find((t) => typeof t !== 'string' && (t.n === '' || t.n.length > CARD_BOUNDS.tokenMax));
  return token
    ? `its {${(token as { n: string }).n}} is empty or longer than ${CARD_BOUNDS.tokenMax} characters`
    : null;
}

const tidy = (src: Source): Source => ({
  book: src.book,
  page: src.page,
  ...(src.endPage !== undefined && { endPage: src.endPage }),
  quote: src.quote.trim(),
});

/**
 * The standing sources: each on its page (whole sentences for lines and rules), duplicates
 * dropped, at most SOURCES_MAX. Failures go alone. `problem` is why none stands, else null.
 */
export function checkSources(
  books: readonly Map<number, string[]>[],
  given: readonly Source[],
): { sources: Source[]; problem: string | null } {
  const sources: Source[] = [];
  let first: string | null = null;
  for (const s of given.map(tidy)) {
    const problem = sourceProblem(books, s);
    if (problem) first ??= problem;
    else if (sources.length < SOURCES_MAX && !sources.some((x) => plain(x.quote) === plain(s.quote))) sources.push(s);
  }
  return { sources, problem: sources.length > 0 ? null : (first ?? 'it cites no rulebook page') };
}

/** Why the first of `figures` isn't in any quote of `at`, or null (`oneFree`: 1 may be "a point"). */
export function figureProblem(
  at: readonly Source[],
  figures: readonly (number | null)[],
  oneFree = false,
): string | null {
  const missing = missingFigure(
    at.map((s) => s.quote),
    figures,
    { oneFree },
  );
  return missing === null ? null : `its ${missing} is not in its quote${at.length > 1 ? 's' : ''}`;
}

/** A rule's counts that the card covers (setup's, if drafted together), once each, in order. */
export function ownCounts(counts: readonly number[] | null, setupCounts: readonly number[] | null): number[] | null {
  return counts === null
    ? null
    : [...new Set(counts)]
        .filter((n) => n >= 1 && n <= COUNT_MAX && (setupCounts === null || setupCounts.includes(n)))
        .sort((a, b) => a - b);
}

/** Why a line is dropped past its sources: no card count, or unclosed bold or blue markup. */
export const ruleProblem = (own: readonly number[] | null, text: string): string | null =>
  (own?.length === 0 ? 'it is for no player count the card covers' : null) ??
  (text.split('**').length % 2 === 0 ? 'its bold or blue markup is not closed' : null);

/**
 * A line's text and sources, or why it goes. Every figure is in its own quotes, bar its player
 * counts and a 1.
 */
export function checkedLine(
  books: readonly Map<number, string[]>[],
  text: string,
  given: readonly Source[],
  counts: readonly number[] | null,
) {
  const { trimmed, problem } = textOf(tidyLines(text), 'the line', LINE_MAX);
  const { sources, problem: sourcesProblem } = checkSources(books, given);
  const missing = missingFigure(
    sources.map((s) => s.quote),
    figuresOfText(withoutStepNumbers(trimmed)),
    { oneFree: true, free: counts },
  );
  return {
    trimmed,
    sources,
    problem:
      problem ??
      sourcesProblem ??
      (missing === null ? null : `its ${missing} is not in its quote${sources.length > 1 ? 's' : ''}`),
  };
}

/** The counts a players line like "2–12" or "4" covers, within the card's bounds; none when it has no number. */
export function playerCounts(players: string | null): number[] {
  const nums = (players ?? '').match(/\d+/g)?.map(Number);
  if (!nums) return [];
  const low = Math.max(1, Math.min(...nums));
  const high = Math.min(COUNT_MAX, Math.max(...nums));
  return Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => low + i);
}
