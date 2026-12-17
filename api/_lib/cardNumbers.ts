// The figures of a card line, held to the quote that backs it (#517). A rule that says "start at 1" or
// "play to 30" must have its 1 or 30 in the line's own quote, or the quote backs a different rule (SETI's
// start score had a quote that never mentioned the start). Imports nothing, as the scripts load it under
// plain Node.

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** The number a word stands for on its own ("seven", "twice"), when it does. */
const WORDS = new Map<string, number>([
  ...ONES.map((w, n): [string, number] => [w, n]),
  ...TENS.map((w, i): [string, number] => [w, (i + 2) * 10]),
  ['hundred', 100],
  ['twice', 2],
  ['double', 2],
  ['pair', 2],
  ['triple', 3],
]);

const FIGURE = /\d{1,3}(?:,\d{3})+|\d+/g;

/** The figures a line's text states in digits (a thousands comma dropped), in the order it states them. */
export function figuresOfText(text: string): number[] {
  return Array.from(text.matchAll(FIGURE), (m) => Number(m[0].replaceAll(',', '')));
}

/** The ones a tens word may be followed by ("twenty-five"). */
const UNITS = new Map(ONES.slice(1, 10).map((w, i): [string, number] => [w, i + 1]));

/** Every figure the text states: digits, number words, and a tens word with a ones word ("twenty-five") as one number too. */
export function figuresIn(text: string): Set<number> {
  const found = new Set(figuresOfText(text));
  const words = Array.from(text.toLowerCase().matchAll(/[a-z]+/g), (m) => m[0]);
  words.forEach((word, i) => {
    const n = WORDS.get(word);
    if (n === undefined) return;
    found.add(n);
    const unit = words.slice(i + 1, i + 2).map((next) => UNITS.get(next))[0];
    if (TENS.includes(word) && unit !== undefined) found.add(n + unit);
    const before = words.slice(i - 1, i).map((prev) => UNITS.get(prev))[0];
    if (word === 'hundred' && before !== undefined) found.add(before * 100);
  });
  return found;
}

/**
 * The first of `figures` that none of `quotes` states, or null when they state all (a line cites
 * several quotes, each backing a part of it, so a figure may sit in any one). Zero and none are free
 * ("scores nothing", a start the rulebook leaves out); so are `free` (a line's own player counts), and
 * with `oneFree` a 1, which "a point" or "each card" says without the figure. A figure is read by its
 * size, a loss of 2 being the quote's 2.
 */
export function missingFigure(
  quotes: string | readonly string[],
  figures: readonly (number | null)[],
  { oneFree = false, free = null as readonly number[] | null } = {},
): number | null {
  const stated = new Set([quotes].flat().flatMap((q) => [...figuresIn(q)]));
  const missing = figures
    .filter((n): n is number => Boolean(n))
    .find((n) => !stated.has(Math.abs(n)) && free?.includes(n) !== true && !(oneFree && Math.abs(n) === 1));
  return missing ?? null;
}
