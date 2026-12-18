// A rulebook's pages as numbered sentences, so Generate cites a sentence by its
// number and the code copies the words: a quote is then exact whatever the line
// breaks, hyphens or symbols of the page's text.
//
// A page's text (under its `[Page n]` marker) is cut into blocks (a paragraph,
// or a list item or table row, which starts one of its own) and each block into
// sentences. The numbers start at 1 on every page. A hyphen that broke a word at
// a line's end is closed up.

const PAGE_MARK_RE = /^[ \t]*\[Page (\d+)\][ \t]*$/gm;
const BULLET_RE = /^[ \t]*(?:[•·▪◦*-]|\d+[.)])[ \t]/;
const HYPHEN_BREAK_RE = /(\p{Ll})-[ \t]*\r?\n[ \t]*(?=\p{Ll})/gu;
// After a full stop, question mark or exclamation mark (and a closing quote or bracket), before a new sentence.
const SENTENCE_END_RE =
  /(?<![A-Za-z]\.[A-Za-z]\.|\b(?:Fig|No|vs|Mr|Mrs|Dr|St|etc)\.)(?<=[.!?]["”’')\]]?)\s+(?=["“‘'([]?[\p{Lu}\p{N}])/u;

/** The most sentences one source may join, and the most characters of them (a longer run is cut after the last sentence that fits). */
export const SENTENCES_MAX = 4;
export const QUOTE_CHARS_MAX = 300;

/** A book's text as `[page, text]` chunks: a text with no `[Page n]` marker is page 1. */
export function pageChunks(text: string): [number, string][] {
  const marks = [...text.matchAll(PAGE_MARK_RE)];
  return marks.length === 0
    ? [[1, text]]
    : marks.map((mark, i) => [Number(mark[1]), text.slice(mark.index + mark[0].length, marks[i + 1]?.index)]);
}

/**
 * A unit over QUOTE_CHARS_MAX (a table row, a merged heading or a list run on with no full stop) can never be cited whole, so it is cut
 * into pieces that fit, each ending at a space, and a piece is a sentence of its own.
 */
export function cutLong(unit: string): string[] {
  const pieces: string[] = [];
  let rest = unit;
  while (rest.length > QUOTE_CHARS_MAX) {
    const space = rest.lastIndexOf(' ', QUOTE_CHARS_MAX);
    const cut = space === -1 ? QUOTE_CHARS_MAX : space;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return [...pieces, rest];
}

/** One page's sentences, in the order of its text. */
export function sentencesOf(chunk: string): string[] {
  const blocks: string[] = [];
  for (const paragraph of chunk.replace(HYPHEN_BREAK_RE, '$1').split(/\r?\n[ \t]*\r?\n/)) {
    let block: string[] = [];
    const close = () => {
      blocks.push(block.join(' '));
      block = [];
    };
    for (const line of paragraph.split(/\r?\n/)) {
      if (BULLET_RE.test(line)) close();
      block.push(line.replace(BULLET_RE, ''));
    }
    close();
  }
  return blocks
    .flatMap((block) => block.replace(/\s+/g, ' ').trim().split(SENTENCE_END_RE))
    .flatMap(cutLong)
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));
}

/** A book's pages as numbered sentences (a page marked twice keeps both runs, in order). */
export function sentencePages(text: string): Map<number, string[]> {
  const pages = new Map<number, string[]>();
  for (const [n, chunk] of pageChunks(text)) pages.set(n, [...(pages.get(n) ?? []), ...sentencesOf(chunk)]);
  return pages;
}

/** A book as the model reads it: each page under its marker, a sentence on a line with its number. */
export const numberedBook = (text: string): string =>
  [...sentencePages(text)]
    .map(([n, sentences]) => [`[Page ${n}]`, ...sentences.map((s, i) => `[s${i + 1}] ${s}`)].join('\n'))
    .join('\n\n');

/**
 * The words of sentences `first` to `last` of a page, joined, or '' when the page or `first` is not there or the first sentence is too long
 * alone. A run past the page's last sentence ends there, and one longer than SENTENCES_MAX or QUOTE_CHARS_MAX is cut
 * after the last sentence that fits (the line's other checks, its figures and what its quote backs, still hold it).
 */
export function quoteOf(
  pages: ReadonlyMap<number, readonly string[]>,
  page: number,
  first: number,
  last: number,
): string {
  const sentences = pages.get(page);
  if (!sentences || first < 1) return '';
  let quote = '';
  for (const sentence of sentences.slice(first - 1, Math.min(last, first + SENTENCES_MAX - 1))) {
    const next = quote === '' ? sentence : `${quote} ${sentence}`;
    if (next.length > QUOTE_CHARS_MAX) break;
    quote = next;
  }
  return quote;
}
