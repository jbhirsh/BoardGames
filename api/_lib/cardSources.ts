// A card line or calculator's sources (#594), up to ten. Older cards name one: `book`, `page`,
// `quote` (null for owner lines), or `source`. `upgradeSources` reads both, so no migration.
// src/data/gameCards.ts mirrors it.

/** The most sources one line or calculator cites. */
export const SOURCES_MAX = 10;

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The card with old single sources turned into `sources` lists, at every depth. */
export function upgradeSources(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(upgradeSources);
  if (!plain(v)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'source') out.sources = x === null ? [] : [x];
    else if (k === 'sources') out[k] = x;
    else if (k !== 'book' && k !== 'page' && k !== 'quote') out[k] = upgradeSources(x);
  }
  if ('book' in v && 'page' in v && 'quote' in v && !('sources' in v)) {
    out.sources = v.book === null ? [] : [{ book: v.book, page: v.page, quote: v.quote }];
  }
  return out;
}
