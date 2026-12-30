// Rulebook find: PDF text items, one transparent span each. Joined into one string so split phrases
// match, then mapped back for highlighting.

/** One text item: what pdf.js's getTextContent returns for a run of text. */
import { must } from '../../shared/must.ts';

export interface TextRun {
  str: string;
  hasEOL?: boolean;
  /** Run height in page units; below MIN_SEARCH_HEIGHT is hidden print (barcodes, legal lines), unsearched. */
  height?: number;
}

/** The smallest text a search reads, in the page's units (points). */
const MIN_SEARCH_HEIGHT = 4;

/** A page's text as one string, with where each item starts in it. */
export interface PageText {
  text: string;
  starts: number[];
}

/** A match as [start, end) offsets into a page's text. */
export type Match = readonly [number, number];

/** The part of one item a match covers, as [from, to) offsets into its str. */
export interface Piece {
  item: number;
  from: number;
  to: number;
}

export function pageText(runs: readonly TextRun[]): PageText {
  let text = '';
  const starts: number[] = [];
  for (const run of runs) {
    starts.push(text.length);
    if (run.height === undefined || run.height >= MIN_SEARCH_HEIGHT) text += run.str;
    if (run.hasEOL) text += '\n';
  }
  return { text, starts };
}

/**
 * Letter-by-letter lowercase, keeping letters whose lowercase is longer (`İ`), so offsets match the
 * original.
 */
function fold(text: string): string {
  return [...text]
    .map((c) => {
      const lower = c.toLowerCase();
      return lower.length === c.length ? lower : c;
    })
    .join('');
}

/**
 * All case-insensitive occurrences; query spaces match any or no whitespace, as PDFs drop or split
 * spaces.
 */
export function findMatches(text: string, query: string): Match[] {
  const words = query.split(/\s+/).filter(Boolean).map(fold);
  if (words.length === 0) return [];
  const haystack = fold(text);
  const found: Match[] = [];
  for (let from = 0; from < haystack.length;) {
    const end = matchEnd(haystack, from, words);
    if (end === -1) from++;
    else {
      found.push([from, end]);
      from = end;
    }
  }
  return found;
}

/** End of a word sequence match from `from`, or -1, allowing any or no whitespace. */
function matchEnd(text: string, from: number, words: string[]): number {
  let at = from;
  for (const [i, word] of words.entries()) {
    if (i > 0) while (/\s/.test(text.charAt(at))) at++;
    if (!text.startsWith(word, at)) return -1;
    at += word.length;
  }
  return at;
}

/** The pieces of each item a match covers, in item order. */
export function piecesOf(page: PageText, runs: readonly TextRun[], [start, end]: Match): Piece[] {
  const pieces: Piece[] = [];
  page.starts.forEach((itemStart, item) => {
    const from = Math.max(start, itemStart) - itemStart;
    const to = Math.min(end, itemStart + must(runs[item]).str.length) - itemStart;
    if (to > from) pieces.push({ item, from, to });
  });
  return pieces;
}
