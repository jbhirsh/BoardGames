// The quality check on a rulebook's extracted text, run by the indexing run
// (scripts/index-files.ts) before any text is written, so a garbled
// extraction fails the run and never reaches the rules assistant (#188,
// #384). A bad rulebook PDF gets past every other check: the text exists and
// has its page markers, and the assistant answers confidently from whatever
// is in it. Two did, and their texts are kept in
// src/__tests__/fixtures/rules-text/ to show the check still catches them:
// - Dominion's base and Intrigue files were both pages of the same fan-made
//   compendium of every expansion. The shared-text measure catches that.
// - Cranium's was the scan's own OCR: lines of two columns run together, with
//   letters split off their words. Words per page and stray letters catch it;
//   most of its words are still real, so the dictionary measure doesn't.
// The dictionary measure is for text with few real words at all, such as a
// font whose letters extract as the wrong ones, or OCR of pictures.
//
// Pure: the dictionary (public/words/enable.txt and additions.txt, the word
// checker's lists) is passed in, as a Set of lowercase words.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Words compared in runs of this many, so shared text means shared sentences, not shared vocabulary. */
const SHINGLE = 5;
/**
 * At most this share of the smaller text's runs may also be in another text.
 * Ticket to Ride - Europe, which restates the base rules, is the closest real
 * pair at 34%; the two compendium extracts shared 67% (66% in the fixtures).
 */
export const MAX_SHARED = 0.5;
/**
 * An image-only page extracts to nothing. Love Letter's small booklet is the
 * lowest real rulebook at 96 words a page; Cranium's OCR had 69.
 */
const MIN_WORDS_PER_PAGE = 80;
/**
 * Lone letters other than "a" and "I" are what OCR leaves when it splits a
 * word ("b a e t"). Cranium's OCR was 9.5% of them. The most in a text
 * kept here is 4.2%, Poetry for Neanderthals: OCR of an illustrated scan,
 * with some noise around readable rules.
 */
const MAX_STRAY_LETTERS = 0.06;
/**
 * The real rulebooks score 82% dictionary words and up, OCR'd scans
 * included; One Night Ultimate Vampire's OCR, 71%, is the one below.
 */
const MIN_DICTIONARY_RATIO = 0.75;

// Checked by hand; keep these lists short, with a reason for each rulebook
// (by key). A rulebook leaves its list once it passes: the check fails for
// one that no longer needs it.
export const FEW_WORDS_OK: Readonly<Record<string, string>> = {
  // The publisher's how-to-play web page printed to five pages, mostly
  // photos: 369 words, and every rule is there.
  'taco-vs-burrito': 'a printed web page, mostly pictures',
};
export const NOISE_OK: Readonly<Record<string, string>> = {
  // The 2025 booklet's printed sheets carry layered text behind their pictures, which extracts as
  // fragments ("cicccitycittyt") and repeated printer marks; its rules text reads in full.
  'catan.5-6-player-extension': 'layered text behind pictures; the rules read in full',
  // One Night Ultimate Vampire's scan, once listed here, has a text layer in its PDF (npm run
  // rules-text-layer) whose words pass. A rulebook whose text is noisy around readable rules goes
  // here, with the reason, or gets a hand transcription as Cranium has.
};

// Two different rulebooks that really restate most of the same sentences, by
// their keys in sorted order joined with "|", with the reason. The check fails
// for a pair that no longer needs it, as for the lists above.
export const SHARED_OK: Readonly<Record<string, string>> = {
  // Pandemic Legacy Season 1 is its own book (the campaign, with its own
  // pages and rules) that restates Pandemic's base rules: 54% shared.
  'pandemic|pandemic-legacy-season-1': "a campaign book that restates the base game's rules",
};

const PAGE_MARKER = /^\[Page \d+\]$/gm;

const body = (text: string) => text.replace(PAGE_MARKER, '');
const pageCount = (text: string) => text.match(PAGE_MARKER)?.length ?? 0;
const words = (text: string) =>
  body(text)
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w));

// Words the list leaves out: one-letter words, and what "can't", "won't"
// and "shan't" leave once their n't is taken off.
const SHORT_WORDS = new Set(['a', 'i', 'ca', 'wo', 'sha']);

/** The word checker's lists, the dictionary the measure reads, from the folder holding them (public/words). */
export function loadDictionary(wordsDir: string): Set<string> {
  return new Set(
    ['enable.txt', 'additions.txt'].flatMap((f) => readFileSync(join(wordsDir, f), 'utf8').split(/\r?\n/)),
  );
}

/** The share of words that are one letter other than "a" or "I", once the punctuation around them is trimmed. */
function strayLetters(text: string): number {
  const all = words(text);
  const stray = all.filter((w) => {
    const core = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return /^\p{L}$/u.test(core) && !/^[aAI]$/.test(core);
  });
  return stray.length / all.length;
}

/** The share of words whose every letter run is a dictionary word ("all-play" checks "all" and "play"). */
function dictionaryRatio(text: string, dictionary: ReadonlySet<string>): number {
  const all = words(text);
  const real = all.filter((w) => {
    const bare = w
      .toLowerCase()
      .replace(/n['’]t\b/g, '')
      .replace(/['’](s|re|ll|ve|d|m)\b/g, '');
    return (bare.match(/\p{L}+/gu) ?? []).every((r) => dictionary.has(r) || SHORT_WORDS.has(r));
  });
  return real.length / all.length;
}

/** The runs of SHINGLE words a text holds. */
export function shingles(text: string): Set<string> {
  const tokens =
    body(text)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const out = new Set<string>();
  for (let i = 0; i + SHINGLE <= tokens.length; i++) out.add(tokens.slice(i, i + SHINGLE).join(' '));
  return out;
}

/** The share of the smaller set's runs the other set also has: 1 when one text is inside the other. */
export function shared(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size === 0) return 0;
  let both = 0;
  for (const s of small) if (large.has(s)) both++;
  return both / small.size;
}

/** The measures a text falls short on, apart from shared text, which takes two texts. */
export function failures(text: string, dictionary: ReadonlySet<string>): string[] {
  return [
    words(text).length / pageCount(text) < MIN_WORDS_PER_PAGE && 'words per page',
    strayLetters(text) > MAX_STRAY_LETTERS && 'stray letters',
    dictionaryRatio(text, dictionary) < MIN_DICTIONARY_RATIO && 'dictionary words',
  ].filter((f): f is string => f !== false);
}

/** What is wrong with the pages' markers: none starts the text at [Page 1], or they skip. */
export function pageProblems(key: string, text: string): string[] {
  const pages = [...text.matchAll(/^\[Page (\d+)\]$/gm)].map((m) => Number(m[1]));
  return !text.startsWith('[Page 1]\n') || pages.some((p, i) => p !== i + 1)
    ? [`rulebook ${key}: its pages aren't marked [Page 1], [Page 2], … in order from its start`]
    : [];
}

/** What is wrong with one rulebook's text on its own (not with how it compares to the others'). */
export function textProblems(
  key: string,
  text: string,
  dictionary: ReadonlySet<string>,
  allowed: { fewWords: Readonly<Record<string, string>>; noise: Readonly<Record<string, string>> } = {
    fewWords: FEW_WORDS_OK,
    noise: NOISE_OK,
  },
): string[] {
  if (text.trim() === '') return [`rulebook ${key}: its text is empty`];
  const marks = pageProblems(key, text);
  if (marks.length > 0) return marks;
  const perPage = words(text).length / pageCount(text);
  const ratio = dictionaryRatio(text, dictionary);
  const stray = strayLetters(text);
  const problems: string[] = [];
  if (key in allowed.fewWords) {
    if (perPage >= MIN_WORDS_PER_PAGE) problems.push(`rulebook ${key} now passes: take it off FEW_WORDS_OK`);
  } else if (perPage < MIN_WORDS_PER_PAGE) {
    problems.push(`rulebook ${key}: ${perPage.toFixed(0)} words a page, under ${MIN_WORDS_PER_PAGE}`);
  }
  if (key in allowed.noise) {
    if (ratio >= MIN_DICTIONARY_RATIO) problems.push(`rulebook ${key} now passes: take it off NOISE_OK`);
  } else if (ratio < MIN_DICTIONARY_RATIO) {
    problems.push(
      `rulebook ${key}: ${(ratio * 100).toFixed(1)}% dictionary words, under ${MIN_DICTIONARY_RATIO * 100}%`,
    );
  }
  if (stray > MAX_STRAY_LETTERS) {
    problems.push(`rulebook ${key}: ${(stray * 100).toFixed(1)}% stray letters, over ${MAX_STRAY_LETTERS * 100}%`);
  }
  return problems;
}

/**
 * Every text (by key) held to the checks, and no two sharing most of their
 * text: one problem per line. `others` are texts already checked (the
 * stored text of the rulebooks a one-game run leaves alone): each of
 * `texts` must share little with them too, and they aren't checked again.
 */
export function qualityProblems(
  texts: Iterable<readonly [string, string]>,
  dictionary: ReadonlySet<string>,
  others: Iterable<readonly [string, string]> = [],
  sharedOk: Readonly<Record<string, string>> = SHARED_OK,
): string[] {
  const entries = [...texts];
  const problems = entries.flatMap(([key, text]) => textProblems(key, text, dictionary));
  const sets = entries.map(([key, text]) => [key, shingles(text)] as const);
  const known = [...others].map(([key, text]) => [key, shingles(text)] as const);
  for (let i = 0; i < sets.length; i++) {
    for (const other of [...sets.slice(i + 1), ...known]) {
      const share = shared(sets[i][1], other[1]);
      const pair = [sets[i][0], other[0]].sort().join('|');
      if (pair in sharedOk) {
        if (share <= MAX_SHARED) problems.push(`rulebooks ${pair} now pass: take the pair off SHARED_OK`);
      } else if (share > MAX_SHARED) {
        problems.push(`rulebooks ${sets[i][0]} and ${other[0]} share ${(share * 100).toFixed(0)}% of their text`);
      }
    }
  }
  return problems;
}
