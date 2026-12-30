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
  onCite?: (href: string, quote: string) => boolean;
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
 * An answer's link opens in a new tab. Page citations open the PDF there unless `onCite` shows the
 * page; modified or middle clicks go to the browser. A citation's title is its accessible name ("p.
 * 11, Base game"); other links are never intercepted.
 */
function AnswerLink({ href, title, children }: ComponentProps<'a'>) {
  const { isCitation, onCite } = useContext(CitationContext);
  const cite = href !== undefined && isCitation(href);
  function click(e: MouseEvent<HTMLAnchorElement>) {
    if (!cite || !onCite || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (onCite(href, citingClause(textBefore(e.currentTarget)))) e.preventDefault();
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

/**
 * Citation links as chips: drops `linkCitations`'s parentheses and trailing full stop, since chips
 * sit on their own line.
 */
function chipCitations(markdown: string): string {
  const link = /\[[^\]]+\]\([^()\s]+(?:\s+"[^"]*")?\)/y;
  const gap = /\s*(?:[,;&]|and)?\s*/y;
  let out = '';
  let from = 0;
  for (let open = markdown.indexOf('('); open !== -1; open = markdown.indexOf('(', from)) {
    const links: string[] = [];
    let at = open + 1;
    for (;;) {
      link.lastIndex = at;
      const found = link.exec(markdown);
      if (!found) break;
      links.push(found[0]);
      gap.lastIndex = link.lastIndex;
      gap.exec(markdown);
      at = gap.lastIndex;
    }
    if (links.length === 0 || markdown[at] !== ')') {
      out += markdown.slice(from, open + 1);
      from = open + 1;
      continue;
    }
    const before = markdown.slice(from, open).trimEnd();
    from = at + 1;
    if (markdown[from] === '.' && (from + 1 === markdown.length || /\s/.test(must(markdown[from + 1])))) from += 1;
    out += `${before}  \n${links.join(' ')}`;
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
  onCite?: (href: string, quote: string) => boolean;
}) {
  return (
    <CitationContext.Provider value={{ isCitation, onCite }}>
      <Suspense fallback={content}>
        <Markdown components={ANSWER_COMPONENTS}>{chipCitations(content)}</Markdown>
      </Suspense>
    </CitationContext.Provider>
  );
}
