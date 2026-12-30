// Text rules for drafted cards (#517): no markup, links, addresses or @names. A copy of
// writeUp.ts's textProblem, which is on the eval's path; a property test keeps them agreeing.
// Imports nothing for plain Node.

// jscpd:ignore-start: writeUp.ts's own, written again on purpose (it is on an eval path); cardText.property.test.ts holds the two equal.
// As collectionRules.ts's `plain`: rendered as text, so markup would show as written.
const MARKUP_RE = /<\/?[a-z][^>]*>|&[a-z]+;/i;

// What a card never holds, since rulebook text could plant it.
const LINK_RES = [
  // The letter nearest the `://`, so that a run is read once.
  /[a-z][0-9+.-]*:\/\//i,
  /\bwww\./i,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|uk|de|fr|info|biz|app|dev|gg|me|us|ca|au|ly|tv|xyz|games?|shop|site|online)\b/i,
  /\[[^[\]]*\]\([^)]*\)/,
  // One character either side of each repeat is enough: a test finds a match anywhere in the line.
  /[\w.+-]@[\w-]+\.[\w-]/,
  /(?:^|[^\w@])@\w/,
];

/** What is wrong with one line of text, or null. */
export function textProblem(text: string, what: string, max: number): string | null {
  if (text === '') return `${what} is blank`;
  if (text.length > max) return `${what} is longer than ${max} characters`;
  if (MARKUP_RE.test(text)) return `${what} holds markup`;
  if (LINK_RES.some((re) => re.test(text))) return `${what} holds a link, an address or an @name`;
  return null;
}
// jscpd:ignore-end

/** The name the SDK gives its own timeout, which a request with no time left is also given. */
export const TIMEOUT_ERROR = 'APIConnectionTimeoutError';

/** Words a game spells out letter by letter (S-P-O-O-N), which keep their capitals. */
const SPELLED_OUT = new Set(['SPOON', 'DONKEY']);
/** A word in all capitals, but for a plural "s" after it. */
const CAPITALS = /(?<!\p{L})\p{Lu}[\p{Lu}'’-]*\p{Lu}(?=s?(?!\p{L}))/gu;
/** Shorter words may be short forms (VP, TV), so the prompt decides those. */
const CAPITALS_FROM = 5;

/** A word spelled out letter by letter ("S-P-O-O-N"), and a Roman numeral. */
const LETTERS = /^\p{Lu}(?:[-–]\p{Lu})+$/u;
const ROMAN = /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

/** `text` with each long word in capitals written normally ("HOGWARTS" to "Hogwarts"). Roman numerals stay. */
const lowered = (text: string): string =>
  text.replace(CAPITALS, (word) =>
    word.replace(/\P{L}/gu, '').length < CAPITALS_FROM ||
    ROMAN.test(word) ||
    LETTERS.test(word) ||
    SPELLED_OUT.has(word)
      ? word
      : word[0] + word.slice(1).toLowerCase(),
  );

/** Every text in a drafted answer in normal capitals, its quoted sources left as the rulebook has them. */
export function normalCapitals<T>(value: T): T {
  if (typeof value === 'string') return lowered(value) as T;
  if (Array.isArray(value)) return (value as unknown[]).map(normalCapitals) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, v]) => [
      key,
      key === 'sources' ? v : normalCapitals(v),
    ]),
  ) as T;
}
