// Rulebook pages as numbered sentences, so Generate cites numbers and code copies words
// exactly. Each `[Page n]` page splits into blocks (paragraphs, list items, table rows), then
// sentences from 1. Line-end hyphens are closed up.

const PAGE_MARK_RE = /^[ \t]*\[Page (\d+)\][ \t]*$/gm;
const BULLET_RE = /^[ \t]*(?:[•·▪◦*-]|\d+[.)])[ \t]/;
const HYPHEN_BREAK_RE = /(\p{Ll})-[ \t]*\r?\n[ \t]*(?=\p{Ll})/gu;
// After a full stop, question mark or exclamation mark (and a closing quote or bracket), before a new sentence.
const SENTENCE_END_RE =
  /(?<![A-Za-z]\.[A-Za-z]\.|\b(?:Fig|No|vs|Mr|Mrs|Dr|St|etc)\.)(?<=[.!?]["”’')\]]?)\s+(?=["“‘'([]?[\p{Lu}\p{N}])/u;

/** How many of a book's pages a line must top or tail, its digits aside, to be the page's furniture. */
const FURNITURE_PAGES = 3;

/** The most sentences (and characters) one source joins; longer runs are cut at a sentence. */
export const SENTENCES_MAX = 4;
export const QUOTE_CHARS_MAX = 300;

const shapeOf = (line: string): string => line.trim().replace(/\d+/g, '#');

/** A page's words: its lines less the blank ones and the furniture at either edge. */
function body(lines: readonly string[], furniture: (line: string) => boolean): string {
  const kept = (line: string) => line.trim() !== '' && !furniture(line);
  return lines.slice(lines.findIndex(kept), lines.findLastIndex(kept) + 1).join('\n');
}

/**
 * Removes running headers, footers and page numbers: top or bottom lines on FURNITURE_PAGES+
 * pages. They would split sentences at page breaks.
 */
function withoutFurniture(chunks: readonly [number, string][]): [number, string][] {
  const pages = chunks.map(([n, chunk]) => [n, chunk.split(/\r?\n/)] as const);
  const seen = new Map<string, number>();
  for (const [, lines] of pages) {
    const words = lines.filter((line) => line.trim() !== '');
    for (const shape of new Set([...words.slice(0, 2), ...words.slice(-2)].map(shapeOf))) {
      seen.set(shape, (seen.get(shape) ?? 0) + 1);
    }
  }
  const furniture = (line: string) => (seen.get(shapeOf(line)) ?? 0) >= FURNITURE_PAGES;
  return pages.map(([n, lines]) => [n, body(lines, furniture)]);
}

/** A book's text as `[page, text]` chunks, without their furniture: a text with no `[Page n]` marker is page 1. */
export function pageChunks(text: string): [number, string][] {
  const marks = [...text.matchAll(PAGE_MARK_RE)];
  return marks.length === 0
    ? [[1, text]]
    : withoutFurniture(
        marks.map((mark, i) => [Number(mark[1]), text.slice(mark.index + mark[0].length, marks[i + 1]?.index)]),
      );
}

/** A unit over QUOTE_CHARS_MAX (table row, unpunctuated list) is cut at spaces, or could never be cited. */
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
 * Sentences `first` to `last` joined, or '' if missing or `first` is too long. Past the page or
 * the limits, cut at a sentence; other line checks still apply.
 */
export function quoteOf(
  pages: ReadonlyMap<number, readonly string[]>,
  page: number,
  first: number,
  last: number,
): string {
  const sentences = pages.get(page);
  if (!sentences || first < 1) return '';
  return joined(sentences.slice(first - 1, Math.min(last, first + SENTENCES_MAX - 1))).quote;
}

/** As many of `sentences`, in order, as fit in QUOTE_CHARS_MAX, joined, and how many that is. */
function joined(sentences: readonly string[]): { quote: string; taken: number } {
  let quote = '';
  let taken = 0;
  for (const sentence of sentences) {
    const next = quote === '' ? sentence : `${quote} ${sentence}`;
    if (next.length > QUOTE_CHARS_MAX) break;
    quote = next;
    taken += 1;
  }
  return { quote, taken };
}

/**
 * A sentence across a page break: `first` to page end, then 1 to `last` of `endPage`. Limits
 * count together; hyphens close. '' if pages aren't adjacent or text is missing.
 */
export function quoteAcross(
  pages: ReadonlyMap<number, readonly string[]>,
  page: number,
  first: number,
  endPage: number,
  last: number,
): string {
  const head = pages.get(page)?.slice(first - 1);
  const tail = pages.get(endPage)?.slice(0, Math.max(last, 0));
  if (endPage !== page + 1 || first < 1 || !head?.length || !tail?.length) return '';
  const sentences = [...head, ...tail].slice(0, SENTENCES_MAX);
  // Empty when the head alone fills the cap.
  const cut = sentences[head.length - 1] ?? '';
  const rest = sentences[head.length];
  const hyphenated = rest !== undefined && /\p{Ll}-$/u.test(cut) && /^\p{Ll}/u.test(rest);
  if (hyphenated) sentences.splice(head.length - 1, 2, `${cut.slice(0, -1)}${rest}`);
  const { quote, taken } = joined(sentences);
  return taken >= head.length + (hyphenated ? 0 : 1) ? quote : '';
}
