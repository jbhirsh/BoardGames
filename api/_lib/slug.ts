/**
 * Shared slug/id shape: lowercase alphanumeric plus hyphens, 1–64 chars,
 * leading alphanumeric. Used for the chat rules-text lookup (its rows are named by it) and for
 * game ids (the ones votes, edits and removals name) alike, kept in one place
 * so the endpoints can't drift apart (each feeds user input into a path or a
 * query).
 */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Whether an id can name a friend's suggestion. Every one is minted as
 * `sug-…`; the prefix also keeps a request from naming one of the id lists
 * that share the `suggestions:` key space (`suggestions:active` and the
 * rest), which a hash read would answer with a WRONGTYPE error.
 */
export const isSuggestionId = (id: string): boolean => id.startsWith('sug-');

/**
 * A readable game id from a game's name: lowercase words joined by hyphens, accents
 * dropped ("Cat in the Box" is `cat-in-the-box`). A run of symbols is one hyphen, so at most
 * one can lead or trail. At most 60 characters, so a number for a clash still fits `SLUG_RE`.
 * Empty when the name has no letter or digit.
 */
export function slugOfName(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return words.slice(0, 60).replace(/-$/, '');
}

/** `slug` itself, or `slug-2`, `slug-3`… the first one `taken` doesn't hold. */
export function freeSlug(slug: string, taken: ReadonlySet<string>): string {
  if (!taken.has(slug)) return slug;
  for (let n = 2; ; n++) {
    const next = `${slug}-${n}`;
    if (!taken.has(next)) return next;
  }
}
