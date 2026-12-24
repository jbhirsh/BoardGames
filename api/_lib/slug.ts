/**
 * The slug/id shape for rules rows and game ids: lowercase, digits, hyphens, 1–64,
 * alphanumeric first. One place, since user input reaches paths and queries.
 */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Whether an id can name a suggestion (`sug-…`). The prefix keeps requests from naming the id
 * lists in the `suggestions:` space, which would give WRONGTYPE.
 */
export const isSuggestionId = (id: string): boolean => id.startsWith('sug-');

/**
 * A readable id from a name: lowercase, hyphenated, accents dropped, at most 60 so a clash
 * number fits `SLUG_RE`. Empty without letters or digits.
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
