// Reads an assistant answer's named rulebooks (tab links) and cited pages (page links). The
// rulebook list is in rulebooks.ts.

import type { Game } from '../data/types';
import { chatParts, rulebooks, type Rulebook } from './rulebooks';
import { must } from '../../shared/must.ts';

/** Lowercase words only: "Cities & Knights" and "cities and knights" match, as do "5–6" and "5-6". */
function bareWords(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

/**
 * Tabs an answer names, in order, among rulebooks it wasn't sent. Named by label or the server's
 * part name ("Monster Box Of Monsters" for "Monster Box 1").
 */
export function mentionedRulebooks(answer: string, game: Game, shown: Rulebook): Rulebook[] {
  const text = bareWords(answer);
  const read = new Set(chatParts(game, shown));
  return rulebooks(game).filter(
    (b) =>
      b.part !== undefined &&
      b.part !== shown.part &&
      !read.has(b.part) &&
      (text.includes(bareWords(b.label)) || text.includes(bareWords(b.part))),
  );
}

// Page citations (asked by api/_lib/rulesAssistant.ts); pages are PDF [Page N] markers. Parentheses
// hold optional names, "p."/"pp." and pages or runs, e.g. "(see p. 3)", "(p. 2 and 4)", "(Catan p.
// 5; Cities And Knights p. 2)". Other content leaves them unchanged.
const GROUP = /\(([^()\n]{1,200})\)/g;
// A page or run ("6–9", "6 to 9") must end at a separator or ")". In "(Catan p. 5, 5–6 Player
// Extension p. 2)", 5–6 is a name.
const PAGES = String.raw`\d{1,4}(?:\s*(?:[-–—]|to)\s*\d{1,4})?(?=\s*(?:$|[,;&]|\band\b))`;
// Between pages: "2, 4", "2 and 4", "2, and 4", "2 & 4".
const AND = String.raw`\s*(?:,\s*(?:and\b)?|&|\band\b)\s*`;
// One citation, after the separator from the one before it. The name is
// everything before "p." that isn't itself a page reference.
const CITE = new RegExp(
  String.raw`((?:\s*(?:[,;&]|\band\b))?\s*)(((?:(?!\bpp?\.\s?\d)[^])*?)\bpp?\.\s?(${PAGES}(?:${AND}${PAGES})*))`,
  'y',
);
const PAGE_OR_RUN = /(\d{1,4})(?:\s*(?:[-–—]|to)\s*(\d{1,4}))?/g;
// Longer runs link only ends, since "pp. 6–40" as 35 links buries the answer.
const LONGEST_RUN = 5;

/** A page to link, or the two ends of a long run. */
type Cited = { page: number } | { from: number; to: number };

/** One parenthesis's citations with preceding separators, or null if it holds anything else. */
function citesIn(inner: string): { sep: string; raw: string; name: string; pages: string }[] | null {
  const cites = [];
  let at = 0;
  for (;;) {
    CITE.lastIndex = at;
    const m = CITE.exec(inner);
    if (!m) break;
    cites.push({ sep: must(m[1]), raw: must(m[2]), name: must(m[3]), pages: must(m[4]) });
    at = CITE.lastIndex;
  }
  return cites.length > 0 && inner.slice(at).trim() === '' ? cites : null;
}

/**
 * A citation's pages, runs up to LONGEST_RUN expanded. Null for page 0 or backwards runs, left as
 * written.
 */
function citedPages(list: string): Cited[] | null {
  const out: Cited[] = [];
  for (const [, a, b] of list.matchAll(PAGE_OR_RUN)) {
    const from = Number(a);
    const to = b === undefined ? from : Number(b);
    if (from < 1 || to < from) return null;
    if (to - from + 1 > LONGEST_RUN) out.push({ from, to });
    else for (let page = from; page <= to; page++) out.push({ page });
  }
  return out;
}

/** A citation's rulebook name without "see", "also" or "see also" before, or "rulebook" after. */
function citedName(text: string): string {
  return bareWords(text)
    .replace(/^ (see )?(also )?/, ' ')
    .replace(/ (rulebook|rules) $/, ' ');
}

/** Text safe inside a Markdown link's [text]. */
const linkText = (text: string) => text.replace(/[\\[\]*_`]/g, '\\$&');

/** One rulebook's pages in a group, as cited. */
interface Linked {
  book: Rulebook;
  named: boolean;
  pages: Cited[];
}

/** A group's parts in order: linked pages, or words left as written, each with its separator. */
type Part = { sep: string; cite: Linked | string };

/**
 * The rulebook a citation means: the one it names, else `unnamed`. Names may carry the game's name
 * first ("Ticket to Ride Europe" is Europe).
 */
function bookFor(name: string, unnamed: Rulebook | undefined, sent: readonly Rulebook[], game: Game) {
  if (name === '') return unnamed;
  const names = (b: Rulebook) => [b.label, b.name, b.part ?? game.slug].map(bareWords);
  return sent.find((b) => names(b).some((n) => ` ${name} `.endsWith(n)));
}

/** Each citation's rulebook and pages, same-rulebook runs merged, or its raw words. */
function partsOf(cites: NonNullable<ReturnType<typeof citesIn>>, sent: readonly Rulebook[], game: Game): Part[] {
  const parts: Part[] = [];
  let last: Rulebook | undefined;
  for (const [i, cite] of cites.entries()) {
    const name = citedName(cite.name).trim();
    // Unnamed, the first citation means the only rulebook sent, and a later one the one before's.
    const unnamed = i > 0 ? last : sent.length === 1 ? sent[0] : undefined;
    const book = bookFor(name, unnamed, sent, game);
    const pages = book && citedPages(cite.pages);
    last = pages ? book : undefined;
    const prev = parts.at(-1)?.cite;
    if (!book || !pages) parts.push({ sep: cite.sep, cite: cite.raw.trim() });
    else if (typeof prev === 'object' && prev.book === book) prev.pages.push(...pages);
    else parts.push({ sep: cite.sep, cite: { book, named: name !== '', pages } });
  }
  return parts;
}

/** A rulebook's pages as links, each page once. `several` is whether the game has more than one. */
function linked({ book, named, pages }: Linked, several: boolean): string {
  const where = several ? book.label : `${book.name} rulebook`;
  // A page past the end still links: the count isn't known here, and the reader says so.
  const link = (page: number, text: string, says: boolean) => {
    const title = says ? '' : ` "${`${text}, ${where}`.replace(/["\\]/g, '\\$&')}"`;
    return `[${linkText(text)}](${book.pdf}#page=${page}${title})`;
  };
  // The tab label only where there are tabs to tell apart.
  const label = named && several ? `${book.label} ` : '';
  const seen = new Set<string>();
  return pages
    .filter((p) => {
      const key = 'page' in p ? `${p.page}` : `${p.from}–${p.to}`;
      return !seen.has(key) && seen.add(key);
    })
    .map((p, i) => {
      const first = i === 0 ? label : '';
      return 'page' in p
        ? link(p.page, `${first}p. ${p.page}`, first !== '')
        : `${link(p.from, `${first}p. ${p.from}`, first !== '')}–${link(p.to, `p. ${p.to}`, false)}`;
    })
    .join(', ');
}

/** Two linked rulebooks are split by "; "; words left as written keep the separator they were written with. */
function joined(parts: readonly Part[], several: boolean): string {
  return parts
    .map((p, i) => {
      const sep =
        i === 0 ? '' : typeof p.cite === 'string' || typeof must(parts[i - 1]).cite === 'string' ? p.sep : '; ';
      return sep + (typeof p.cite === 'string' ? p.cite : linked(p.cite, several));
    })
    .join('');
}

/**
 * Links each cited page. A bare "(p. 5)" is the own book if sent alone, or the last named one.
 * Unnamed links get an accessible title, text first (WCAG 2.5.3). Unsent books or page 0 stay as
 * written.
 */
export function linkCitations(answer: string, game: Game, shown: Rulebook): string {
  const books = rulebooks(game);
  const read = new Set(chatParts(game, shown));
  const sent = books.filter((b) => b.part === undefined || read.has(b.part));
  return answer.replace(GROUP, (whole, inner: string) => {
    const cites = citesIn(inner);
    if (!cites) return whole;
    const parts = partsOf(cites, sent, game);
    if (parts.every((p) => typeof p.cite === 'string')) return whole;
    return `(${joined(parts, books.length > 1)})`;
  });
}

/**
 * The rulebook and page a linkCitations link opens, among the game's own; null otherwise or for
 * page 0 or >9999.
 */
export function citedPage(href: string, game: Game): { book: Rulebook; page: number } | null {
  const m = /^(.+)#page=([1-9]\d{0,3})$/.exec(href);
  if (!m) return null;
  const book = rulebooks(game).find((b) => b.pdf === m[1]);
  return book ? { book, page: Number(m[2]) } : null;
}

/** Rulebooks and pages an answer's citations open, deduplicated, in cite order. */
export function citationsIn(answer: string, game: Game, shown: Rulebook): { book: Rulebook; page: number }[] {
  const found = new Map<string, { book: Rulebook; page: number }>();
  for (const [, href] of linkCitations(answer, game, shown).matchAll(/\]\(([^\s)]+)/g)) {
    const cited = citedPage(must(href), game);
    if (cited) found.set(must(href), cited);
  }
  return [...found.values()];
}
