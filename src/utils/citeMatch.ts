// Finds the passage a citation points to: the cited page's stretch sharing most words with the
// citing answer. It widens to sentences. Matching is fuzzy and needs enough overlap, since wrong
// highlights are worse than none.

import type { Match, TextRun } from './pdfSearch';
import { must, present } from '../../shared/must.ts';

/** A word of a text: its stem, and where it is, as [start, end) offsets. */
export interface Word {
  stem: string;
  start: number;
  end: number;
}

const list = (text: string) => text.trim().split(/\s+/);

// Words that say nothing about which rule is meant. Matched on the word as
// written (lowercased, apostrophes gone), before stemming.
const STOPWORDS = new Set(
  list(`
  a an the and or but nor if then than so as at by for from in into of off on onto to with within without
  is are was were be been being am do does did done doing have has had having
  it its this that these those there here which who whom whose what when where why how
  you your yours we our us they their them he she him her his i me my
  can cannot could may might must shall should will would not no only also just
  each every any all some both either neither other another such same more most very too
  out up down over under again once about after before until while during between through
  still even yes own instead however because since
  dont cant wont isnt arent doesnt didnt youre theyre thats theres
  page pages rule rules rulebook rulebooks
`),
);

// Thresholds: distinct shared answer words, non-generic among them, and share of answer words found
// together.
const MIN_MATCHED = 3;
const MIN_DISTINCT = 2;
const MIN_SHARE = 0.5;
// Passage length cap in page words, as a multiple of answer length (rulebooks are wordier), with a
// floor.
const SPAN_FACTOR = 1.5;
const MIN_SPAN = 12;
// How near sentence ends must be to widen to them.
const BACK_WORDS = 8;
const AHEAD_WORDS = 14;

// Letters or digits, keeping apostrophes ("can’t") and line-break hyphens ("de-\nvelopment").
const WORD = /[\p{L}\p{N}]+(?:['’‘ʼ][\p{L}\p{N}]+)*(?:-\n[\p{L}\p{N}]+)*/gu;
const JOINS = /['’‘ʼ]|-\n/g;
const SUFFIXES = ['ies', 'ing', 'ed', 'es', 's'];
// Endings after which a doubled consonant is undoubled ("winning", "robbed").
const DOUBLING = new Set(['ing', 'ed', 'er']);

// Ubiquitous rulebook words: counted, but not enough alone.
const GENERIC = new Set([
  ...list('player card turn game take draw play hand deck put get use make give').map((w) => stem(w)),
  '1',
]);

// Number words as the digits rulebooks often print instead ("steal one" for "steal 1").
const NUMBERS = new Map(
  list('one two three four five six seven eight nine ten eleven twelve').map((w, i) => [w, String(i + 1)]),
);

/**
 * A light stem so "moves/moved/moving" and "winner/win" match. It drops endings (keeping 3 letters;
 * "-ies" to "y"), "-er", doubled consonant, final "e". Only needs consistency.
 */
export function stem(word: string): string {
  const [dropped, suffix] = withoutSuffix(word);
  let base = dropped;
  let cut = suffix;
  if (base.endsWith('er') && base.length >= 5) {
    base = base.slice(0, -2);
    cut = 'er';
  }
  if (DOUBLING.has(cut) && /([^aeioulsfz])\1$/.test(base)) base = base.slice(0, -1);
  return base.length > 3 && base.endsWith('e') ? base.slice(0, -1) : base;
}

/** `word` without its first ending that leaves 3 letters, and the ending cut ('' for none). */
function withoutSuffix(word: string): [string, string] {
  if (word.endsWith('ss')) return [word, ''];
  const suffix = SUFFIXES.find((s) => word.endsWith(s) && word.length - s.length >= 3);
  if (suffix === undefined) return [word, ''];
  return [word.slice(0, -suffix.length) + (suffix === 'ies' ? 'y' : ''), suffix];
}

/** The words of a text, lowercased and stemmed, with where each one is. */
export function words(text: string): (Word & { plain: string })[] {
  return [...text.matchAll(WORD)].map((m) => {
    const plain = m[0].toLowerCase().replace(JOINS, '');
    return { plain, stem: NUMBERS.get(plain) ?? stem(plain), start: m.index, end: m.index + m[0].length };
  });
}

/** Whether a word can tell one rule from another: no stopword, and no stray letter. */
function meaningful(word: { plain: string }): boolean {
  return !STOPWORDS.has(word.plain) && (word.plain.length > 1 || /\d/.test(word.plain));
}

// A citation group's parentheses, "(p. 5)" or "(Catan p. 5, 11)".
const CITATION = /\([^()]*\bpp?\.\s*\d[^()]*\)/g;
// Sentence end: . ? ! (and closing quote) before a space, or a line break.
const SENTENCE_END = /[.!?]['"’”]*\s|\n/g;

/**
 * The words a citation closes: back to the previous sentence or citation, excluding its parenthesis
 * and earlier pages.
 */
export function citingClause(before: string): string {
  const open = before.lastIndexOf('(');
  const text = open >= 0 && !before.includes(')', open) ? before.slice(0, open) : before;
  let from = 0;
  for (const m of text.matchAll(CITATION)) from = Math.max(from, m.index + m[0].length);
  for (const m of text.matchAll(SENTENCE_END)) from = Math.max(from, m.index + m[0].length);
  return text
    .slice(from)
    .replace(/^[\s,;:–—-]+/, '')
    .trim();
}

// A sentence's end in the text between two words, with any closing quote or
// bracket after it.
const ENDS = /^[^\p{L}\p{N}]*?[.!?]['"’”)\]]*/u;
// A line starting with a capital, digit, bracket or quote: heading end or paragraph start, without
// full stop.
const NEW_LINE = /\n[^\S\n]*[\p{Lu}\p{N}(“"‘]/u;
const OPENERS = '(["“‘';

/** The length of the longest run of `a` found, in order, in `b`. */
function inOrder(a: readonly string[], b: readonly string[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    for (let j = 0; j < b.length; j++)
      next.push(x === b[j] ? must(row[j]) + 1 : Math.max(must(row[j + 1]), must(next[j])));
    row = next;
  }
  return must(row[b.length]);
}

/**
 * A candidate passage (words `from`–`to`): clause words held, sentence ends crossed, in-order count
 * and rarity (findCited).
 */
type Window = { found: string[]; crossed: number; ordered: number; rarity: number; from: number; to: number };

/** What every window of one page is read against. */
interface Search {
  all: ReturnType<typeof words>;
  wanted: ReadonlySet<string>;
  freq: ReadonlyMap<string, number>;
  span: number;
  /** A sentence ends after word k, or a heading does. */
  endsAfter: readonly boolean[];
}

/** The clause words held from word `i` on: how rare and how far, plus sentence ends crossed. */
function heldFrom({ all, wanted, freq, span, endsAfter }: Search, i: number) {
  const found: string[] = [];
  let rarity = 0;
  let to = i;
  let crossing = 0;
  let crossed = 0;
  for (let j = i; j < Math.min(all.length, i + span); j++) {
    if (j > i && endsAfter[j - 1]) crossing++;
    const s = must(all[j]).stem;
    if (!wanted.has(s) || found.includes(s)) continue;
    found.push(s);
    if (!GENERIC.has(s)) rarity += 1 / must(freq.get(s));
    to = j;
    crossed = crossing;
  }
  return { found, rarity, to, crossed };
}

/** The window starting at word `i`, or null where it holds too little of the clause. */
function windowAt(search: Search, order: readonly string[], i: number): Window | null {
  const { found, rarity, to, crossed } = heldFrom(search, i);
  const distinct = found.filter((s) => !GENERIC.has(s)).length;
  if (found.length < MIN_MATCHED || distinct < MIN_DISTINCT || found.length < search.wanted.size * MIN_SHARE)
    return null;
  // Three words spread over two sentences are as likely a coincidence.
  if (crossed > 0 && found.length <= MIN_MATCHED) return null;
  return { found, crossed, ordered: inOrder(order, found), rarity, from: i, to };
}

/**
 * The likeliest passage for a citing clause as [start, end) offsets, or null. Needs three
 * meaningful words, two non-generic, and half; more across sentences. Widened to near sentence
 * ends, never across `breaks`.
 */
export function findCited(page: string, clause: string, breaks: readonly number[] = []): Match | null {
  const said = words(clause);
  const order = [...new Set(said.filter(meaningful).map((w) => w.stem))];
  const wanted = new Set(order);
  const all = words(page);
  const freq = new Map<string, number>();
  for (const w of all) freq.set(w.stem, (freq.get(w.stem) ?? 0) + 1);
  const span = Math.max(MIN_SPAN, Math.round(said.length * SPAN_FACTOR));
  const gap = (k: number) => page.slice(must(all[k]).end, all[k + 1]?.start);
  const crosses = (a: number, b: number) => breaks.some((at) => at > a && at <= b);
  const endsAfter = all.map((w, k) => ENDS.test(gap(k)) || crosses(w.end, all[k + 1]?.start ?? page.length));

  const search: Search = { all, wanted, freq, span, endsAfter };
  let best: Window | null = null;
  for (let i = 0; i < all.length; i++) {
    const window = windowAt(search, order, i);
    if (window && (best === null || better(window, best))) best = window;
  }
  if (!best) return null;
  return widen(page, all, endsAfter, best.from, best.to);
}

/** A passage cut by a page break: its part on each page (null where it has none) and its words. */
export interface Across {
  match: Match | null;
  next: Match | null;
  passage: string;
}

/** Scores for a found quote word, a missing one, and a skipped page word (alignFrom). */
const FOUND = 2;
const SKIPPED = -1;

/** Share of maximum score needed to mark a quote. */
const ACROSS_SHARE = 0.6;

/**
 * A page-break quote (#594): start on `first`, rest on `next`. Stored quotes are verbatim, so matched
 * whole, in order, stopwords included. Each cut is tried; intervening page furniture is skipped.
 * Single-page quotes stay there; null if too little is found.
 */
export function findCitedAcross(first: string, next: string, quote: string): Across | null {
  const said = words(quote).map((w) => w.stem);
  const before = words(first);
  const after = words(next);
  // The quote's first k words matched on the first page, and its last k, read backwards, on the next.
  const heads = alignFrom(
    said,
    before.map((w) => w.stem),
  );
  const tails = alignFrom(said.toReversed(), after.map((w) => w.stem).toReversed());
  const score = (k: number) => must(heads[k]).score + must(tails[said.length - k]).score;
  // Try one page before cutting, so stray words elsewhere never win ties.
  let cut = score(0) >= score(said.length) ? 0 : said.length;
  for (let k = 1; k < said.length; k++) if (score(k) > score(cut)) cut = k;
  if (said.length === 0 || score(cut) < said.length * FOUND * ACROSS_SHARE) return null;
  const head = must(heads[cut]);
  const tail = must(tails[said.length - cut]);
  const match = head.from === null ? null : spanOf(first, must(before[head.from]), must(before[present(head.to)]));
  const rest =
    tail.from === null
      ? null
      : spanOf(next, must(after[after.length - 1 - present(tail.to)]), must(after[after.length - 1 - tail.from]));
  return {
    match,
    next: rest,
    passage: [match && first.slice(...match), rest && next.slice(...rest)].filter(Boolean).join(' '),
  };
}

/** Best match of a quote run: score, first and last page words. */
interface Run {
  score: number;
  from: number | null;
  to: number | null;
}

/**
 * Per k, the best local alignment of the first k quote words anywhere. Ties go to the latest end: nearest the page
 * break, reading first page forwards, next backwards.
 */
function alignFrom(said: readonly string[], page: readonly string[]): Run[] {
  const none: Run = { score: 0, from: null, to: null };
  // row[j]: the best match of the words so far that ends at or before page word j - 1.
  let row: Run[] = Array.from({ length: page.length + 1 }, () => none);
  const best: Run[] = [none];
  for (let i = 0; i < said.length; i++) {
    const dropped = (run: Run): Run => ({ ...run, score: run.score + SKIPPED });
    const nextRow: Run[] = [dropped(must(row[0]))];
    let top = nextRow[0];
    for (let j = 1; j <= page.length; j++) {
      const hit = said[i] === page[j - 1];
      const took: Run = hit
        ? { score: must(row[j - 1]).score + FOUND, from: must(row[j - 1]).from ?? j - 1, to: j - 1 }
        : dropped(must(row[j - 1]));
      const run = [took, dropped(must(row[j])), dropped(must(nextRow[j - 1]))].reduce((a, b) =>
        b.score > a.score ? b : a,
      );
      nextRow.push(run);
      if (run.score >= must(top).score) top = run;
    }
    row = nextRow;
    best.push(must(top));
  }
  return best;
}

/** Words `a` through `b`, with opening quote or bracket and full stop. */
function spanOf(page: string, a: Word, b: Word): Match {
  let start = a.start;
  while (start > 0 && OPENERS.includes(page.charAt(start - 1))) start--;
  return [start, b.end + (ENDS.exec(page.slice(b.end))?.[0].length ?? 0)];
}

/** Whether one candidate passage beats another (see findCited). */
function better(a: Window, b: Window): boolean {
  const net = (w: Window) => w.found.reduce((sum, s) => sum + (GENERIC.has(s) ? 0.5 : 1), 0) - w.crossed / 2;
  const rarer = a.rarity - b.rarity;
  // The first thing that tells them apart decides; positive favours `a`.
  const verdict = [
    net(a) - net(b),
    b.crossed - a.crossed,
    Math.abs(rarer) > 1e-9 ? rarer : 0,
    b.to - b.from - (a.to - a.from),
    a.ordered - b.ordered,
  ].find((d) => d !== 0);
  return (verdict ?? 0) > 0;
}

/** Words `from` to `to`, widened to nearby sentence ends (findCited). */
function widen(page: string, all: readonly Word[], endsAfter: readonly boolean[], from: number, to: number): Match {
  let start = must(all[from]).start;
  for (let k = from, n = 0; n <= BACK_WORDS; k--, n++) {
    // A sentence, heading or paragraph starts at word k.
    if (k === 0 || endsAfter[k - 1] || NEW_LINE.test(page.slice(must(all[k - 1]).end, must(all[k]).start + 1))) {
      start = must(all[k]).start;
      // With the bracket or quote it opens with: "(2) Then…", "“Distance…".
      while (start > 0 && OPENERS.includes(page.charAt(start - 1))) start--;
      break;
    }
  }
  let end = must(all[to]).end;
  for (let k = to, n = 0; n <= AHEAD_WORDS; k++, n++) {
    if (endsAfter[k]) {
      // Through its full stop, or to the end of a heading, which has none.
      end = must(all[k]).end + (ENDS.exec(page.slice(must(all[k]).end))?.[0].length ?? 0);
      break;
    }
  }
  return [start, end];
}

/** A pdf.js text item's lettering: font and transform (fourth number is height). */
export interface StyledRun extends TextRun {
  fontName?: string;
  transform?: readonly number[];
}

/**
 * Offsets (from pageText `starts`) where font or size changes at a line break, e.g. headings;
 * widening never crosses one.
 */
export function lineBreaks(runs: readonly StyledRun[], starts: readonly number[]): number[] {
  const out: number[] = [];
  let last: StyledRun | null = null;
  let newLine = false;
  runs.forEach((run, i) => {
    if (run.str.trim() !== '') {
      if (last && newLine && (run.fontName !== last.fontName || run.transform?.[3] !== last.transform?.[3]))
        out.push(must(starts[i]));
      last = run;
      newLine = false;
    }
    if (run.hasEOL) newLine = true;
  });
  return out;
}

/** The first few words of a passage, for a screen reader: "If you roll a 7…". */
export function passageStart(text: string, count = 6): string {
  const first = text.trim().split(/\s+/);
  return first.length > count ? `${first.slice(0, count).join(' ')}…` : first.join(' ');
}
