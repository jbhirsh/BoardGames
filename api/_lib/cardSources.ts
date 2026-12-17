// The places a card line or calculator comes from (#594): a list of up to six rulebook sources, each a book, a
// page and the page's own words. An older card names one place in the line itself (`book`, `page`, `quote`, all
// null for a line the owner wrote) or in a calculator's `source` (an object, or null); `upgradeSources` reads
// either as the list, so nothing is migrated and a card written before this one still reads. The browser's reader
// has the same function (src/data/gameCards.ts), as `api` and `src` can't import each other: a test holds them equal.

/** The most sources one line or calculator cites. */
export const SOURCES_MAX = 6;

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The card with each older single source turned into a `sources` list, all the way down; a new card comes back as it is. */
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
