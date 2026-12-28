import type { PieceWords } from '../data/ruleWords';

/**
 * Marks the pieces a rule names (#836), as `{piece 2: robber}`: `lineMarks` cuts the line there
 * and `LineText` draws the words. Each entry is marked once a line, where the line first names it.
 *
 * The longest phrase wins, so "Longest Road" is never a road.
 */

export interface Phrase {
  /** Every character it matches, brackets gone. */
  text: string;
  /** What to mark, as offsets in it. */
  from: number;
  to: number;
  /** Written with a capital, so only the same capitals match. */
  exact: boolean;
  /** Its entry in the list. */
  entry: number;
  /** The entry has no pieces: these words name something else. */
  skip: boolean;
}

const phraseOf = (words: string, entry: number, skip: boolean): Phrase => {
  const [before = '', marked = '', after = ''] = words.includes('[') ? words.split(/[[\]]/) : ['', words];
  const text = before + marked + after;
  return { text, from: before.length, to: before.length + marked.length, exact: /[A-Z]/.test(text), entry, skip };
};

/** A list's phrases, longest first. */
export const phrasesOf = (list: readonly PieceWords[]): Phrase[] =>
  list
    .flatMap(({ pieces, words }, i) => words.map((w) => phraseOf(w, i, pieces.length === 0)))
    .sort((a, b) => b.text.length - a.text.length);

/** Whether a word goes on through this character: "ore" isn't in "more", nor "die" in "die-cut". */
const inWord = (c: string | undefined) => c !== undefined && /[\w-]/.test(c);

function phraseAt(text: string, at: number, phrases: readonly Phrase[]): Phrase | undefined {
  if (inWord(text[at - 1])) return undefined;
  return phrases.find((p) => {
    const end = at + p.text.length;
    const found = text.slice(at, end);
    return (p.exact ? found === p.text : found.toLowerCase() === p.text) && !inWord(text[end]);
  });
}

/**
 * Words with their pieces marked. Marks they already have are passed over whole. `seen` holds the
 * entries the line has already marked, as its list is marked a cell at a time.
 */
export function markPieces(text: string, phrases: readonly Phrase[], seen: Set<number>): string {
  let marked = '';
  let at = 0;
  while (at < text.length) {
    const markEnd = text[at] === '{' ? text.indexOf('}', at) + 1 : 0;
    const phrase = phraseAt(text, at, phrases);
    const end = markEnd || at + (phrase?.text.length ?? 1);
    const words = text.slice(at, end);
    if (phrase && !phrase.skip && !seen.has(phrase.entry)) {
      seen.add(phrase.entry);
      marked += `${words.slice(0, phrase.from)}{piece ${phrase.entry}: ${words.slice(phrase.from, phrase.to)}}${words.slice(phrase.to)}`;
    } else marked += words;
    at = end;
  }
  return marked;
}
