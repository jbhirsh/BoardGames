// One chip for each rulebook page a rule cites (#915). The sources that open the same page share a chip,
// and the reader marks the words of each. A rule is only ever given its own sources.
import type { Cite } from '../data/setupTypes';

/** Words for the reader to mark, and the page they end on when a page break cuts them. */
export interface Passage {
  quote: string;
  endPage?: number;
}

/** A chip: a cite, with the other passages it marks on its page. */
export interface PageCite extends Cite {
  /** The other sources' words, each one once. */
  more?: readonly Passage[];
}

const passageOf = ({ quote, endPage }: Cite): Passage[] =>
  quote === undefined || quote === '' ? [] : [{ quote, ...(endPage === undefined ? {} : { endPage }) }];

/**
 * One chip from the sources of one rulebook page. A passage a page break cuts comes first, so the chip
 * names both pages and `quote` and `endPage` stay together.
 */
function joined(cites: readonly [Cite, ...Cite[]]): PageCite {
  const [{ part, page }] = cites;
  const endPage = cites.find((c) => c.endPage !== undefined)?.endPage;
  const passages = cites.flatMap(passageOf);
  const once = passages.filter((p, i) => passages.findIndex((q) => q.quote === p.quote) === i);
  const [first, ...more] = once.toSorted((a, b) => Number(a.endPage === undefined) - Number(b.endPage === undefined));
  return {
    page,
    ...(endPage === undefined ? {} : { endPage }),
    ...(first ? { quote: first.quote } : {}),
    ...(part === undefined ? {} : { part }),
    ...(more.length > 0 ? { more } : {}),
  };
}

/** A rule's sources as its chips: one for each rulebook and page, in the order each is first cited. */
export function onePerPage(cites: readonly Cite[]): PageCite[] {
  const pages = new Map<string, [Cite, ...Cite[]]>();
  for (const cite of cites) {
    const key = `${cite.part ?? ''} ${cite.page}`;
    const same = pages.get(key);
    if (same) same.push(cite);
    else pages.set(key, [cite]);
  }
  return [...pages.values()].map(joined);
}

/**
 * The further passages a jump to `page` asks for, read from the history entry. Only passages that are
 * words, each ending on the next page at most.
 */
export function passagesAt(value: unknown, page: number): Passage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((p: unknown): Passage[] => {
    const { quote, endPage } = (p ?? {}) as { quote?: unknown; endPage?: unknown };
    if (typeof quote !== 'string' || quote === '') return [];
    return [{ quote, ...(endPage === page + 1 ? { endPage: page + 1 } : {}) }];
  });
}
