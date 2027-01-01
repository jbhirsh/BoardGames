// An answer in the rules chat (RulesChat.tsx): its bubble, its Markdown and its citation links.
import { createContext, lazy, Suspense, useContext, type ComponentProps, type MouseEvent } from 'react';
import type { Components } from 'react-markdown';
import { citingClause } from '../utils/citeMatch';
import { tapTargetClass } from './sharedClasses';
import { must, present } from '../../shared/must.ts';

// The answers' formatter loads with the first chat opened. Where it can't, the words show as they are.
const Markdown = lazy(() =>
  import('react-markdown').catch(() => ({ default: ({ children }: { children?: string | null }) => <>{children}</> })),
);

// Answer link handlers. A context, not per-render components, which would remount links and lose
// focus mid-answer.
const CitationContext = createContext<{
  isCitation: (href: string) => boolean;
  onCite?: (href: string, ...quotes: readonly string[]) => boolean;
}>({
  isCitation: () => false,
});

/** The answer's text before a link, in the paragraph or list item that holds it. */
function textBefore(link: HTMLElement): string {
  const range = document.createRange();
  range.setStart(link.closest('p, li') ?? present(link.parentElement), 0);
  range.setEndBefore(link);
  // Another citation's chip reads as the parenthesis it was, which ends the words before it.
  const words = range.cloneContents();
  for (const chip of words.querySelectorAll('a[data-cite]')) chip.replaceWith(`(${chip.textContent})`);
  // The line the chips sit on is a break, not the end of the sentence before it.
  for (const br of words.querySelectorAll('br')) {
    const after = present(br.nextSibling);
    after.textContent = present(after.textContent).replaceAll('\n', ' ');
  }
  return words.textContent;
}

/**
 * The words closed by each citation of a chip's page, within the chip's point. A point is a paragraph,
 * a list item or a table cell. One empty string where there are none.
 */
function clausesFor(chip: HTMLAnchorElement): [string, ...string[]] {
  const point = (el: Element) => el.closest('p, li, td, th') ?? el.parentElement;
  const own = point(chip);
  const clauses = [...present(own).querySelectorAll<HTMLAnchorElement>('a[data-cite]')]
    .filter((a) => a.getAttribute('href') === chip.getAttribute('href') && point(a) === own)
    .map((a) => citingClause(textBefore(a)));
  const [first = '', ...more] = [...new Set(clauses.filter(Boolean))];
  return [first, ...more];
}

/**
 * An answer's link opens in a new tab. Page citations open the PDF there unless `onCite` shows the
 * page; modified or middle clicks go to the browser. A citation's title is its accessible name ("p.
 * 11, Base game"); other links are never intercepted.
 */
function AnswerLink({ href, title, children }: ComponentProps<'a'>) {
  const { isCitation, onCite } = useContext(CitationContext);
  const cite = href !== undefined && isCitation(href);
  // A page cited again later in the point draws no chip here. The later chip marks these words too.
  if (cite && title === SAID_AGAIN)
    return (
      <a href={href} data-cite="" hidden>
        {children}
      </a>
    );
  function click(e: MouseEvent<HTMLAnchorElement>) {
    if (!cite || !onCite || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (onCite(href, ...clausesFor(e.currentTarget))) e.preventDefault();
  }
  return (
    <a
      href={href}
      title={cite ? undefined : title}
      aria-label={cite ? title : undefined}
      className={cite ? citationChipClass : undefined}
      data-cite={cite ? '' : undefined}
      target="_blank"
      rel="noopener noreferrer"
      onClick={click}
    >
      {children}
    </a>
  );
}

/** A page citation in an answer: the page chip the cards use, after the words it closes. */
const citationChipClass = `mx-0.5 my-1 inline-flex h-6 items-center rounded-control bg-blue-bg px-2.5 align-middle text-[12px] font-semibold text-blue no-underline! [word-spacing:-0.2em] ${tapTargetClass}`;

/** The title that marks a citation whose page its point cites again further on. */
const SAID_AGAIN = 'said-again';

/**
 * Citation links as chips: drops `linkCitations`'s parentheses and trailing full stop, since chips
 * sit on their own line. A point (a line, or a table cell) shows one chip for each page: the last.
 */
function chipCitations(markdown: string): string {
  const link = /\[([^\]]+)\]\(([^()\s]+)(?:\s+"[^"]*")?\)/y;
  const gap = /\s*(?:[,;&]|and)?\s*/y;
  let out = '';
  let from = 0;
  for (let open = markdown.indexOf('('); open !== -1; open = markdown.indexOf('(', from)) {
    const links: { whole: string; text: string; href: string }[] = [];
    let at = open + 1;
    for (;;) {
      link.lastIndex = at;
      const found = link.exec(markdown);
      if (!found) break;
      links.push({ whole: found[0], text: must(found[1]), href: must(found[2]) });
      gap.lastIndex = link.lastIndex;
      gap.exec(markdown);
      at = gap.lastIndex;
    }
    if (links.length === 0 || markdown[at] !== ')') {
      out += markdown.slice(from, open + 1);
      from = open + 1;
      continue;
    }
    // What is left of the point: up to the line's end, or the table cell's.
    const rest = must(markdown.slice(at).split(/[\n|]/)[0]);
    let shown = false as boolean;
    const chips = links.map(({ whole, text, href }) => {
      if (rest.includes(`](${href})`) || rest.includes(`](${href} `)) return `[${text}](${href} "${SAID_AGAIN}")`;
      shown = true;
      return whole;
    });
    // With no chip left here, the sentence runs on as it was, full stop and all.
    if (!shown) {
      out += `${markdown.slice(from, open).trimEnd()}${chips.join('')}`;
      from = at + 1;
      continue;
    }
    const before = markdown.slice(from, open).trimEnd();
    from = at + 1;
    if (markdown[from] === '.' && (from + 1 === markdown.length || /\s/.test(must(markdown[from + 1])))) from += 1;
    out += `${before}  \n${chips.join(' ')}`;
  }
  return out + markdown.slice(from);
}

// No pictures: one an answer named would be fetched from any address, taking the question's words with it.
const ANSWER_COMPONENTS: Components = { a: AnswerLink, img: ({ alt }) => <>{alt}</> };

export const NO_CITATIONS = () => false;

/** An answer's Markdown, its citations as chips: `onCite` shows the page a tapped one names. */
export function AnswerText({
  content,
  isCitation,
  onCite,
}: {
  /** The answer, its citations already linked (utils/citations). */
  content: string;
  isCitation: (href: string) => boolean;
  onCite?: (href: string, ...quotes: readonly string[]) => boolean;
}) {
  return (
    <CitationContext.Provider value={{ isCitation, onCite }}>
      <Suspense fallback={content}>
        <Markdown components={ANSWER_COMPONENTS}>{chipCitations(content)}</Markdown>
      </Suspense>
    </CitationContext.Provider>
  );
}
