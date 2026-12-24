// A card line's figures must be in its quote (#517), or the quote backs another rule. SETI's
// start score never mentioned the start. Imports nothing: scripts load it under plain Node.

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

/** Every figure stated: digits, number words, and "twenty-five" as one too. */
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
 * The first of `figures` no quote states, or null. Zero is free, as are `free` counts and,
 * with `oneFree`, 1 ("a point"). Compared by size (a loss of 2 is 2).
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
