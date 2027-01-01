// A citation's jump in the reader (PdfReader.tsx): the page and passages it asks for, and what is
// announced about it.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Match } from '../utils/pdfSearch';
import type { Passage } from '../utils/pageCites';
import { findCited, findCitedAcross, lineBreaks, passageStart } from '../utils/citeMatch';
import { safeSessionStorage } from '../client/safeStorage';
import type { PageTextData } from '../pdfjs/documents';
import { must, present } from '../../shared/must.ts';

// Jumps made (location key, book, page), so Back or reload doesn't rejump;
// per session.
const JUMPS = 'pdf-reader:jumps';
const jumpsMade = new Set<string>();

function madeJumps(): Set<string> {
  try {
    for (const id of JSON.parse(safeSessionStorage.get(JUMPS) ?? '[]') as string[]) jumpsMade.add(id);
  } catch {
    // Not the list rememberJump writes: this page load's jumps still count.
  }
  return new Set(jumpsMade);
}

function rememberJump(id: string) {
  jumpsMade.add(id);
  // Where storage is blocked, this page load's jumps are still remembered.
  safeSessionStorage.set(JUMPS, JSON.stringify([...jumpsMade].slice(-50)));
}

/**
 * A live region empties and sets a frame later, so repeats are read.
 * Additions join unsaid words or follow separately.
 */
function useAnnouncement(): [string, (text: string) => void, (more: string) => void] {
  const [text, setText] = useState('');
  const frame = useRef(0);
  // The words waiting for their frame.
  const coming = useRef<string | null>(null);
  const say = useCallback((next: string) => {
    cancelAnimationFrame(frame.current);
    setText('');
    coming.current = next;
    frame.current = requestAnimationFrame(() => {
      coming.current = null;
      setText(next);
    });
  }, []);
  const add = useCallback((more: string) => say(coming.current === null ? more : `${coming.current}. ${more}`), [say]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return [text, say, add];
}

/**
 * A citation's page request: `key` per tap, `place` the book, `quote` the
 * cited words to mark.
 */
export interface Jump {
  page: number;
  key: string;
  place?: string;
  quote?: string;
  /** The page after `page`, for a quote that a page break cuts. */
  endPage?: number;
  /** Further passages cited on the same page, each marked too. */
  more?: readonly Passage[];
}

/** A passage found: its offset (and next page's if cut) and first words. */
interface Found {
  match: Match | null;
  next: Match | null;
  start: string;
}

/** What a jump marks: the stretches on its page and the next, how many passages, and the first one's words. */
export interface Marking {
  here: readonly Match[];
  next: readonly Match[];
  count: number;
  start: string;
}

type TextOf = (n: number) => Promise<PageTextData>;

/** The cited words on their page, or across the break to the next. */
async function findPassage({
  doc,
  textOf,
  page,
  endPage,
  quote,
}: {
  doc: PDFDocumentProxy;
  textOf: TextOf;
  page: number;
  endPage: number | undefined;
  quote: string;
}): Promise<Found | null> {
  if (endPage !== undefined && endPage <= doc.numPages) {
    const [first, next] = await Promise.all([textOf(page), textOf(endPage)]);
    const at = findCitedAcross(first.text.text, next.text.text, quote);
    return at && { match: at.match, next: at.next, start: passageStart(at.passage) };
  }
  const { runs, text } = await textOf(page);
  const match = findCited(text.text, quote, lineBreaks(runs, text.starts));
  return match && { match, next: null, start: passageStart(text.text.slice(...match)) };
}

/** Every cited passage that can be found, together; null when none can. */
async function findMarking(
  at: { doc: PDFDocumentProxy; textOf: TextOf; page: number },
  passages: readonly Passage[],
): Promise<Marking | null> {
  const each = await Promise.all(
    passages.map(({ quote, endPage }) => findPassage({ ...at, quote, endPage }).catch(() => null)),
  );
  const found = new Map(each.flatMap((f) => (f ? [[JSON.stringify([f.match, f.next]), f] as const] : [])));
  // In reading order, so the words announced are those highest on the page. One all on the next page comes last.
  const place = (f: Found) => f.match?.[0] ?? Number.MAX_SAFE_INTEGER;
  const [first, ...rest] = [...found.values()].sort((a, b) => place(a) - place(b));
  if (!first) return null;
  const all = [first, ...rest];
  return {
    here: all.flatMap((f) => (f.match ? [f.match] : [])),
    next: all.flatMap((f) => (f.next ? [f.next] : [])),
    count: all.length,
    start: first.start,
  };
}

/** How the announcement names what is marked. */
function highlightedAs(marking: Marking | null, page: number | undefined, endPage: number | undefined): string {
  if (marking && marking.count > 1) return `Highlighted ${marking.count} passages`;
  if (!marking || marking.next.length === 0) return 'Highlighted';
  return marking.here.length > 0 ? `Highlighted across pages ${page} and ${endPage}` : `Highlighted on page ${endPage}`;
}

export function useCitation({
  doc,
  src,
  jump,
  textOf,
  unmarked,
}: {
  doc: PDFDocumentProxy | null;
  src: string;
  jump: Jump | undefined;
  textOf: TextOf;
  /** The jump whose marked passage a search has since cleared. */
  unmarked: string | null;
}) {
  // A citation's jump, unless this reader's page was already left there:
  // the jumps made before it opened are passed over.
  const [made] = useState(madeJumps);
  const jumpId = jump ? `${jump.key} ${src} ${jump.page}` : null;
  const wanted = jump && !made.has(present(jumpId)) ? jump : null;
  const target = doc && wanted && wanted.page <= doc.numPages ? wanted : null;
  const missing = doc && wanted && wanted.page > doc.numPages ? wanted.page : null;
  const pageCount = doc?.numPages ?? 0;

  // Page heights up to the target are read first, so mixed sizes don't shift
  // the scroll. The passage search runs meanwhile, unawaited, as text takes
  // a second on phones.
  const [known, setKnown] = useState<{ id: string | null; ratios: (number | undefined)[] }>({ id: null, ratios: [] });
  const [found, setFound] = useState<{ id: string | null; marking: Marking | null }>({ id: null, marking: null });
  const upTo = target?.page;
  const quote = target?.quote;
  const endPage = target?.endPage;
  // Read when the jump is: its passages don't change without its key.
  const others = useEffectEvent(() => target?.more ?? []);
  useEffect(() => {
    // A target has a document, as only one that opened has a page to go to.
    if (upTo === undefined) return;
    let cancelled = false as boolean;
    void Promise.all(
      Array.from({ length: upTo }, (_, i) =>
        present(doc)
          .getPage(i + 1)
          .then(
            (page) => {
              const base = page.getViewport({ scale: 1 });
              return base.height / base.width;
            },
            () => undefined,
          ),
      ),
    ).then((ratios) => {
      if (cancelled) return;
      setKnown((prev) => ({
        id: jumpId,
        ratios: Array.from(
          { length: Math.max(prev.ratios.length, ratios.length) },
          (_, i) => ratios[i] ?? prev.ratios[i],
        ),
      }));
    });
    if (quote) {
      void findMarking({ doc: present(doc), textOf, page: upTo }, [{ quote, endPage }, ...others()]).then((marking) => {
        if (!cancelled) setFound({ id: jumpId, marking });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [doc, upTo, jumpId, quote, endPage, textOf]);
  const cited = target && known.id === jumpId ? target : null;
  // Marked from the jump until the next jump or search.
  const marking = cited && unmarked !== jumpId && found.id === jumpId ? found.marking : null;
  // During a jump only its page draws, so others delay neither it nor the
  // height reads. The ring awaits its image. Arrival is announced politely
  // with the passage's first words.
  const [said, say, add] = useAnnouncement();
  // The jump whose place has been said, and whether its passage may still be.
  const told = useRef<{ id: string; more: boolean } | null>(null);
  const book = target?.place;
  const marked = marking?.start;
  const highlighted = highlightedAs(marking, upTo, endPage);
  const [landedId, setLandedId] = useState<string | null>(null);
  // Only the cited page calls these, so there is a jump.
  const onJump = useCallback(() => rememberJump(present(jumpId)), [jumpId]);
  const onLanded = useCallback(
    (takenOver: boolean) => {
      setLandedId(jumpId);
      if (told.current?.id === jumpId) return;
      told.current = { id: present(jumpId), more: marked === undefined && !takenOver };
      // The page's text is usually read by now. A passage found later is added, unless the visitor scrolled
      // away.
      const where = book ? `${book}, page ${upTo}` : `Page ${upTo}`;
      say(marked ? `${where}. ${highlighted}: ${marked}` : where);
    },
    [jumpId, upTo, book, marked, highlighted, say],
  );
  const going = target && landedId !== jumpId ? target.page : null;
  useEffect(() => {
    const jumped = told.current;
    // `more` is set only while no passage was marked at the landing, so one is marked now.
    if (jumped?.id !== jumpId || !jumped.more) return;
    jumped.more = false;
    add(`${highlighted}: ${must(marked)}`);
  }, [marked, highlighted, jumpId, add]);

  // Past-the-end citations (model error) say so, per tap.
  const [noted, note] = useAnnouncement();
  const missingId = missing === null ? null : jumpId;
  useEffect(() => {
    if (missingId === null) return;
    rememberJump(missingId);
    note(`This rulebook has ${pageCount} pages, so it has no page ${missing}.`);
  }, [missingId, missing, pageCount, note]);

  return { cited, marking, known, said, noted, missing, going, jumpId, onJump, onLanded };
}
