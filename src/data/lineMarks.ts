/**
 * The marks in a rule card line (#696) or a description's section (#697), never HTML. The page,
 * review sheet and editor read them.
 *
 * - `**First round.**` is bold.
 * - `**5**` or `**6th**` changes with the player count, so it is blue. A setup line stores
 *   `{ n: '5' }`, and the editor shows `{5}`.
 * - `{pick}` links to the first-player picker. `{pick: Choose a Hero}` gives it words.
 * - `{piece 2: robber}` has a picture (`markPieces`).
 * - `{timer: sand timer}` opens a timer (`markTimer`).
 *
 * A line for every count loses its number marks first (`plainRule`, `setupCardOf`).
 */

/** A number alone, as a mark holds it: 5, 6th, 1,000, 2–3, +2, $5, 4+, 50%. */
import { must } from '../../shared/must.ts';

const NUMBER = String.raw`[+−-]?\$?\d[\d,.–-]*(?:st|nd|rd|th|[%+])?`;
const NUMBER_MARK = new RegExp(String.raw`\*\*(${NUMBER})\*\*`, 'g');

/** What the link to the first-player picker says unless its line gives it words of its own. */
const PICK_WORDS = 'Pick a player';

/** A run of a line's words, drawn one way. */
export interface Run {
  text: string;
  kind: 'plain' | 'number' | 'pick' | 'piece' | 'timer';
  bold: boolean;
  /** A piece's entry in its game's list. */
  piece?: number;
}

/** A rule as the owner edits it: `**5**` as `{5}`, and bold words as they are. */
export const ruleToText = (text: string): string => text.replace(NUMBER_MARK, '{$1}');

/** `**5**` as 5, and every other mark as it is. */
export const numbersPlain = (text: string): string => text.replace(NUMBER_MARK, '$1');

/** The inverse of `ruleToText`, for a rule the owner has edited: `{5}` as `**5**`. */
export const textToRule = (text: string): string =>
  text.replace(/\{([^{}]+)\}/g, (braced, words: string) => (words.trim() === '' ? braced : `**${words.trim()}**`));

/** A setup line's pieces as one string, with `{5}` for a number that changes and `{pick}` for the link. */
export function setupToText(text: readonly (string | { n: string } | { pick: string })[]): string {
  return text
    .map((t) =>
      typeof t === 'string' ? t : 'n' in t ? `{${t.n}}` : t.pick === PICK_WORDS ? '{pick}' : `{pick: ${t.pick}}`,
    )
    .join('');
}

/** The words of the pick link that braces hold (`pick`, or `pick: Choose a Hero`), or null when they hold no link. */
export function pickWords(braced: string): string | null {
  const link = /^\s*pick\s*(?::(.*))?$/is.exec(braced);
  return link && (link[1]?.trim() || PICK_WORDS);
}

/** A line's words cut where its marks start and end. */
export function runsOf(text: string): Run[] {
  // Each split on one capture group alternates words and what it captured, so the odd entries are the marks.
  return ruleToText(text)
    .split(/\*\*(.+?)\*\*/)
    .flatMap((stretch, i) =>
      stretch.split(/\{([^{}]+)\}/).map((words, j): Run => {
        const bold = i % 2 === 1;
        if (j % 2 === 0) return { text: words, kind: 'plain', bold };
        const piece = /^piece (\d+): (.+)$/.exec(words);
        if (piece) return { text: must(piece[2]), kind: 'piece', bold, piece: Number(piece[1]) };
        const timer = /^timer: (.+)$/.exec(words);
        if (timer) return { text: must(timer[1]), kind: 'timer', bold };
        const link = pickWords(words);
        return link === null ? { text: words, kind: 'number', bold } : { text: link, kind: 'pick', bold };
      }),
    )
    .filter((run) => run.text !== '');
}

/** A line in words alone, for a name read aloud: no marks, and its list as one sentence. */
export function spoken(text: string): string {
  return runsOf(text)
    .map((r) => r.text)
    .join('')
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^(?:[-•]|\d{1,2}[.)])\s+/, '')
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim())
        .join(', ')
        .trim(),
    )
    .filter((l) => l !== '')
    .reduce((said, l) => (said === '' ? l : `${said}${/[.,:;!?]$/.test(said) ? '' : ','} ${l}`), '');
}
