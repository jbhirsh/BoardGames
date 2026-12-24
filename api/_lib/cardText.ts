// Text rules for drafted cards (#517): no markup, links, addresses or @names. A copy of
// writeUp.ts's textProblem, which is on the eval's path; a property test keeps them agreeing.
// Imports nothing for plain Node.

// jscpd:ignore-start: writeUp.ts's own, written again on purpose (it is on an eval path); cardText.property.test.ts holds the two equal.
// As collectionRules.ts's `plain`: rendered as text, so markup would show as written.
const MARKUP_RE = /<\/?[a-z][^>]*>|&[a-z]+;/i;

// What a card never holds, since rulebook text could plant it.
const LINK_RES = [
  /[a-z][a-z0-9+.-]*:\/\//i,
  /\bwww\./i,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|uk|de|fr|info|biz|app|dev|gg|me|us|ca|au|ly|tv|xyz|games?|shop|site|online)\b/i,
  /\[[^\]]*\]\([^)]*\)/,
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
