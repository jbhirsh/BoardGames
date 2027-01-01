// First, so the methods pdf.js's modern build expects are there before its code
// runs (its worker loads them too, pdfjs/worker.ts).
import '../pdfjs/polyfills';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SubmitEvent,
} from 'react';
import { findMatches, type Match } from '../utils/pdfSearch';
import { CANT_SHOW } from './cantShow';
import { OFF_SCREEN, renderQueue } from '../pdfjs/renderQueue';
import { readerOpens, textOf as readTextOf, warmPage } from '../pdfjs/documents';
import { pdfNoteClass } from './sharedClasses';
import { must, present } from '../../shared/must.ts';
import { PdfPage } from './PdfPage';
import { useCitation, type Jump } from './pdfCitation';
import { BarRow, SearchBar, SearchResults } from './PdfSearchBar';
import { searchStatus, type Hit, type SearchResult } from './pdfSearchStatus';
import { useRulebookDocument } from './usePdfDocument';

// The rules page's pdf.js viewer (phone browsers can't): selectable,
// searchable, citation-marked. Loaded on demand. Pages are canvases under
// text at column width and device ratio, drawn near screen.

// Concurrent draws besides requested ones: the worker draws one at a time,
// so more delays the visible.
const RENDERS = 1;
/**
 * Follows device pixel ratio: zoom changes it without CSS width, blurring
 * pages.
 */
function usePixelRatio(): number {
  const [ratio, setRatio] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    // Matches only the ratio it was made for, so it changes when that does.
    const query = window.matchMedia(`(resolution: ${ratio}dppx)`);
    const changed = () => setRatio(window.devicePixelRatio || 1);
    query.addEventListener('change', changed);
    return () => query.removeEventListener('change', changed);
  }, [ratio]);
  return ratio;
}

/**
 * True after scrolling down past the reader's top, until scrolling up,
 * hiding the bar; `on` false shows it.
 */
function useScrollHidden(on: boolean, reader: RefObject<HTMLElement | null>) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      // The page can scroll as a tab changes, while the reader is not on it.
      const stuck = (reader.current?.getBoundingClientRect().top ?? 0) < -8;
      if (y > last + 6 && stuck) setHidden(true);
      else if (y < last - 3 || !stuck) setHidden(false);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [reader]);
  return on && hidden;
}

const NO_MATCHES: readonly Match[] = [];

/** Which page is at the top of the screen, and how far into it. */
function readingPlace(pages: HTMLElement): { page: number; into: number } | null {
  for (const [i, el] of [...pages.children].entries()) {
    const box = el.getBoundingClientRect();
    if (box.bottom > 0 && box.height > 0) return { page: i, into: Math.max(0, -box.top) / box.height };
  }
  return null;
}

export type { Jump };

/** A page an answer cites in another rulebook, to have ready before it is tapped. */
export interface Warm {
  src: string;
  page: number;
}

/**
 * `jump` scrolls to a cited page once per `key` (not on Back). `warm`
 * pre-draws cited pages in other books. `onFail` hears load failure;
 * `failNote` replaces it (null: nothing yet).
 */
export default function PdfReader({
  src,
  title,
  jump,
  warm,
  onFail,
  failNote = CANT_SHOW,
  actions,
  middle,
}: {
  src: string;
  title: string;
  jump?: Jump;
  warm?: readonly Warm[];
  onFail?: (src: string) => void;
  failNote?: ReactNode;
  /** The rulebook's own controls (download, open), drawn at the toolbar's right. */
  actions?: ReactNode;
  /** The Rule Helper's button, in the middle of the toolbar. */
  middle?: ReactNode;
}) {
  const { doc, failed, ratio, texts } = useRulebookDocument(src, onFail);
  const [width, setWidth] = useState(0);
  const pixels = usePixelRatio();
  const pagesRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<(() => boolean) | null>(null);
  const place = useRef<{ page: number; into: number } | null>(null);
  const drawnWidth = useRef(0);
  const [queue] = useState(() => renderQueue(RENDERS));

  const [query, setQuery] = useState('');
  // The toolbar's search is a magnifier until it is tapped, then the field.
  const [searchOpen, setSearchOpen] = useState(false);
  const readerRef = useRef<HTMLElement>(null);
  const barHidden = useScrollHidden(!searchOpen, readerRef);
  const fieldRef = useRef<HTMLInputElement>(null);
  // Opened by a tap on the magnifier, so the keyboard is wanted. Closing gives focus back to it.
  const magnifierRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (searchOpen) present(fieldRef.current).focus();
    else if (wasOpen.current) magnifierRef.current?.focus();
    wasOpen.current = searchOpen;
  }, [searchOpen]);
  const [searched, setSearched] = useState('');
  // The last search's matches, and whether the rulebook had no text to search.
  const [result, setResult] = useState<SearchResult | null>(null);
  const hits = result?.hits ?? null;
  const [current, setCurrent] = useState(0);
  const [searching, setSearching] = useState(false);
  const searchId = useRef(0);
  // The jump whose marked passage a search has since cleared.
  const [unmarked, setUnmarked] = useState<string | null>(null);

  // The rulebooks kept open are closed once the rules page is left.
  useEffect(() => readerOpens(), []);

  // Warm cited books when the answer lands: after on-screen pages, before
  // near ones, once own book is laid out.
  const [placed, setPlaced] = useState(false);
  const onPlaced = useCallback(() => setPlaced(true), []);
  // Open and load outside the queue, so network stalls hold nothing.
  useEffect(() => {
    if (!placed) return;
    let cancelled = false as boolean;
    const dequeues: (() => void)[] = [];
    for (const w of warm ?? []) {
      if (w.src === src) continue;
      void warmPage(w.src, w.page).then((draw) => {
        if (draw && !cancelled) dequeues.push(queue.add({ order: () => OFF_SCREEN, run: draw }));
      });
    }
    return () => {
      cancelled = true;
      dequeues.forEach((dequeue) => dequeue());
    };
  }, [placed, warm, src, queue]);

  // Redraw on width change (rotation), keeping the top page at top.
  useEffect(() => {
    const box = present(pagesRef.current);
    const remember = () => {
      // Rotation reflow scrolls; remember place only at the drawn width.
      if (Math.floor(box.getBoundingClientRect().width) === drawnWidth.current) place.current = readingPlace(box);
    };
    window.addEventListener('scroll', remember, { passive: true });
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(must(entry).contentRect.width)));
    ro.observe(box);
    return () => {
      window.removeEventListener('scroll', remember);
      ro.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    drawnWidth.current = width;
    const box = pagesRef.current;
    const at = place.current;
    const el = at && present(box).children[at.page];
    if (!el || window.scrollY === 0) return;
    const top = el.getBoundingClientRect();
    window.scrollBy(0, top.top + at.into * top.height);
  }, [width]);

  const textOf = useCallback((n: number) => readTextOf(texts.current, present(doc), n), [doc, texts]);

  async function search(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = query.trim();
    if (!doc || !q) return;
    const id = ++searchId.current;
    setSearching(true);
    setUnmarked(jumpId);
    // Every page's text at once: each may be its own download.
    const pages = await Promise.all(
      Array.from({ length: doc.numPages }, (_, i) =>
        // A page that won't load is left out; the rest are still searched.
        textOf(i + 1).then(
          ({ text }) => text.text,
          () => '',
        ),
      ),
    );
    const found: Hit[] = pages.flatMap((text, i) => findMatches(text, q).map((match) => ({ page: i + 1, match })));
    const anyText = pages.some((text) => text.trim() !== '');
    if (id !== searchId.current) return;
    setSearching(false);
    setSearched(q);
    setResult({ hits: found, scanned: !anyText });
    setCurrent(0);
  }

  const byPage = useMemo(() => {
    const map = new Map<number, Match[]>();
    hits?.forEach(({ page, match }) => {
      const onPage = map.get(page);
      if (onPage) onPage.push(match);
      else map.set(page, [match]);
    });
    return map;
  }, [hits]);

  // The last search's marks, count and arrows go, one still running included.
  function clearSearch() {
    searchId.current += 1;
    setSearching(false);
    setSearched('');
    setResult(null);
    setCurrent(0);
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery('');
    clearSearch();
  }

  // Escape anywhere in the reader puts an open search away, its arrows included.
  const escaped = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !searchOpen) return;
    e.preventDefault();
    closeSearch();
  });
  useEffect(() => {
    const reader = present(readerRef.current);
    const onKey = (e: KeyboardEvent) => escaped(e);
    reader.addEventListener('keydown', onKey);
    return () => reader.removeEventListener('keydown', onKey);
  }, []);

  const active = hits?.[current] ?? null;
  const step = (by: number) => setCurrent((c) => (c + by + present(hits).length) % present(hits).length);

  const { cited, marking, known, said, noted, missing, going, jumpId, onJump, onLanded } = useCitation({
    doc,
    src,
    jump,
    textOf,
    unmarked,
  });

  const status = searchStatus({ searching, result, searched, active, current, missing, noted });

  return (
    <section
      ref={readerRef}
      className="pdf-reader mb-4 overflow-clip rounded-control border border-border bg-surface print:hidden"
      aria-label={title}
    >
      {/* Not once the rulebook has failed, with nothing to search. */}
      {!failed && (
        <SearchBar
          middle={middle}
          hidden={barHidden}
          open={searchOpen}
          onOpen={() => setSearchOpen(true)}
          query={query}
          onQuery={(next) => {
            setQuery(next);
            if (next === '') clearSearch();
          }}
          onClose={closeSearch}
          onSubmit={(e) => void search(e)}
          ready={!!doc}
          fieldRef={fieldRef}
          magnifierRef={magnifierRef}
          actions={actions}
        />
      )}
      {/* A rulebook that can't be shown keeps its download and open: they are
          then the only way to read it. */}
      {failed && (actions || middle) && <BarRow middle={middle} actions={actions} />}
      {/* Not the status line, whose growing would move the pages mid-jump. */}
      <div className="sr-only" aria-live="polite">
        {said}
      </div>
      {failed && failNote}
      {!failed && !doc && <p className={pdfNoteClass}>Loading the rulebook…</p>}
      <div className="flex flex-col gap-px bg-border" ref={pagesRef}>
        {doc &&
          Array.from({ length: doc.numPages }, (_, i) => (
            <PdfPage
              key={i}
              doc={doc}
              n={i + 1}
              width={width}
              pixels={pixels}
              ratio={ratio}
              textOf={textOf}
              matches={byPage.get(i + 1) ?? NO_MATCHES}
              current={active?.page === i + 1 ? active.match : null}
              quoted={
                (cited?.page === i + 1
                  ? marking?.here
                  : cited && cited.page + 1 === i + 1
                    ? marking?.next
                    : undefined) ?? NO_MATCHES
              }
              parts={
                cited?.page === i + 1 && marking && marking.next.length > 0
                  ? [marking.here.length > 0 && 'here', 'next'].filter(Boolean).join(' ')
                  : undefined
              }
              revealRef={revealRef}
              total={doc.numPages}
              known={known.ratios[i]}
              cited={cited?.page === i + 1 ? cited.key : null}
              onJump={onJump}
              onLanded={onLanded}
              held={going !== null}
              leads={going === i + 1}
              queue={queue}
              onPlaced={onPlaced}
            />
          ))}
      </div>
      {!failed && <SearchResults status={status} searching={searching} matches={hits?.length ?? 0} onStep={step} />}
    </section>
  );
}
