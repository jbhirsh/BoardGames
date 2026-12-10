// Find-in-rulebook for the rulebook reader. A PDF page's text arrives as a list
// of items (runs of text in one font), and the reader draws one transparent
// span per item over the page image. Search runs over the page's items joined
// into one string, so a phrase split across items still matches, and each
// match maps back to the items it covers so it can be highlighted in place.

/** One text item: what pdf.js's getTextContent returns for a run of text. */
export interface TextRun {
  str: string;
  hasEOL?: boolean;
  /** The run's height in the page's units; a run under MIN_SEARCH_HEIGHT is hidden print (a barcode's digits, a legal line) and is never searched. */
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
 * The string in lower case, a letter at a time, keeping any letter whose
 * lower case is longer (`İ` becomes two code units): offsets in the result
 * are offsets in the original, and the query and the text fold the same way.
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
 * Every place the query occurs, ignoring case. Spaces in the query match any
 * run of whitespace, or none, since PDFs often drop or split the space
 * between words across items.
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

/** Where a match of the words starting at `from` ends, or -1: each word in turn, with any whitespace, or none, between. */
function matchEnd(text: string, from: number, words: string[]): number {
  let at = from;
  for (const [i, word] of words.entries()) {
    if (i > 0) while (/\s/.test(text[at])) at++;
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
    const to = Math.min(end, itemStart + runs[item].str.length) - itemStart;
    if (to > from) pieces.push({ item, from, to });
  });
  return pieces;
}
