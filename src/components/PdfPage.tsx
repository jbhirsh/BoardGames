// One page of the reader (PdfReader.tsx): its canvas, text layer and marks, and a citation's jump to it.

import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import { type Match } from '../utils/pdfSearch';
import { planMarks } from '../utils/pdfMarks';
import { drawOrder, OFF_SCREEN, type RenderQueue } from '../pdfjs/renderQueue';
import { type PageTextData } from '../pdfjs/documents';
import { must, present } from '../../shared/must.ts';
import { centreMark, offTarget, revealPassage, scrollToPage, scrollerOf, showPage, toTop } from './pdfScroll';

// Pages this near are drawn; others free canvases, fitting 50 pages in phone
// memory.
const NEAR = '1000px 0px';
// A cap on one page's canvas, in pixels: iOS refuses canvases past its
// memory budget and draws them blank.
const MAX_PIXELS = 4_000_000;
// How long a page jumped to from a citation keeps its ring before it fades
// (the page's pdf-page--cited outline).
const RING_MS = 1600;

/** A promise with its resolve to hand, and whether it has been called. */
interface Deferred {
  promise: Promise<boolean>;
  resolve: (value: boolean) => void;
  done: boolean;
}

function deferred(): Deferred {
  const d = { done: false } as Deferred;
  d.promise = new Promise<boolean>((resolve) => {
    d.resolve = (value) => {
      d.done = true;
      resolve(value);
    };
  });
  return d;
}

interface PageProps {
  doc: PDFDocumentProxy;
  n: number;
  width: number;
  /** The screen's device pixel ratio, which the page image is drawn for. */
  pixels: number;
  ratio: number;
  textOf: (n: number) => Promise<PageTextData>;
  matches: readonly Match[];
  current: Match | null;
  /** The passage a citation points to, or the part of it on this page. */
  quoted: Match | null;
  /** Set on the page jumped to when a page break cuts the passage: the pages holding it (`here`, `next`). */
  parts: string | undefined;
  /** The jump's passage still to be brought on screen, tried again as each page is marked. */
  revealRef: RefObject<(() => boolean) | null>;
  /** How many pages the rulebook has, for the page's name. */
  total: number;
  /** The page's height to width, when the reader has read it ahead of drawing. */
  known: number | undefined;
  /** Set while a citation asks for this page: the jump's key, new for each tap. */
  cited: string | null;
  /** Called as a jump to this page starts. */
  onJump: () => void;
  /**
   * Called when a jump here ends: drawn (or failed), or taken over
   * (`takenOver`).
   */
  onLanded: (takenOver: boolean) => void;
  /**
   * During a jump pages draw and lay nothing for nearness, so none delays
   * the target.
   */
  held: boolean;
  /** Set while a jump to this page is on its way: drawn at once, wherever it is. */
  leads: boolean;
  /** The reader's queue of pages to draw. */
  queue: RenderQueue;
  /** Called once the page knows whether it is near the screen, and has asked to be drawn if it is. */
  onPlaced: () => void;
}

export function PdfPage({
  doc,
  n,
  width,
  pixels,
  ratio,
  textOf,
  matches,
  current,
  quoted,
  parts,
  revealRef,
  total,
  known,
  cited,
  onJump,
  onLanded,
  held,
  leads,
  queue,
  onPlaced,
}: PageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  // Drawing nearness, frozen while held, caught up after the jump.
  const [live, setLive] = useState(false);
  const [seen, setSeen] = useState(false);
  if (!held && live !== near) {
    setLive(near);
    // Coming near, or going away, which it can only do once seen.
    setSeen(true);
  }
  const [height, setHeight] = useState(ratio);
  // Resolves once the canvas has the image (true) or failed (false), anew
  // after redraws.
  const [firstPaint] = useState(deferred);
  const painted = useRef(firstPaint);
  const [layer, setLayer] = useState<{ divs: HTMLElement[]; data: PageTextData } | null>(null);

  // Whether the page is near the screen, followed as the reader scrolls.
  const placed = useEffectEvent(onPlaced);
  useEffect(() => {
    const box = present(boxRef.current);
    const io = new IntersectionObserver(
      (entries) => {
        setNear(must(entries[entries.length - 1]).isIntersecting);
        placed();
      },
      { root: scrollerOf(box), rootMargin: NEAR },
    );
    io.observe(box);
    return () => io.disconnect();
  }, []);

  // A browser may drop a canvas's image and hand it back blank. Draw it again.
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    const canvas = present(canvasRef.current);
    const redraw = () => setRestored((times) => times + 1);
    canvas.addEventListener('contextrestored', redraw);
    return () => canvas.removeEventListener('contextrestored', redraw);
  }, []);

  // The page image, drawn when near, matched, cited or jumped to; freed
  // when far. Queued: asked, on-screen, nearest; text read in turn.
  // `drawing` settles when done or cancelled.
  const asked = leads || current !== null || cited !== null;
  const drawn = live || asked;
  const drawing = useRef<Promise<unknown>>(Promise.resolve());
  // A closing page isn't asked its place; until removed it sorts after
  // on-screen ones.
  const order = useEffectEvent(() => {
    const box = boxRef.current;
    if (!box) return OFF_SCREEN;
    const { top, bottom } = box.getBoundingClientRect();
    const view = scrollerOf(box).getBoundingClientRect();
    return drawOrder({ top: top - view.top, bottom: bottom - view.top }, view.height, asked);
  });
  useEffect(() => {
    const canvas = present(canvasRef.current);
    // The image drawn before (or the failure) is going, so a new promise.
    if (painted.current.done) painted.current = deferred();
    if (!drawn || width === 0) {
      canvas.width = canvas.height = 0;
      drawing.current = Promise.resolve();
      return;
    }
    let cancelled = false as boolean;
    let task: RenderTask | null = null;
    let over = () => {};
    drawing.current = new Promise((resolve) => {
      over = () => resolve(undefined);
    });
    // Cancelled while loading, before drawing, it still frees its queue
    // slot.
    let stop = () => {};
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    // A cancelled render rejects too; it leaves the promise to the drawing after it.
    const failed = () => {
      if (!cancelled) painted.current.resolve(false);
    };
    const draw = () =>
      doc.getPage(n).then((page) => {
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: width / base.width });
        setHeight(base.height / base.width);
        const dpr = Math.min(pixels, 2, Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height)));
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        task = page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
        // A failed render leaves the page blank, and the download link above
        // the reader still works.
        return task.promise.then(() => painted.current.resolve(true), failed);
      }, failed);
    const dequeue = queue.add({
      order: () => order(),
      run: async () => {
        try {
          await Promise.race([
            stopped,
            (async () => {
              await draw();
              if (!cancelled) await textOf(n);
            })(),
          ]);
        } finally {
          over();
        }
      },
    });
    return () => {
      cancelled = true;
      stop();
      dequeue();
      task?.cancel();
      over();
    };
  }, [doc, n, width, pixels, drawn, restored, queue, textOf]);

  // A page already waiting its turn when it is asked for goes ahead now.
  useEffect(() => {
    if (asked) queue.next();
  }, [asked, queue]);

  // Text layer laid once near (cheap, stays) and on width change, after
  // drawing. Cited-passage pages lay at once, for the jump.
  const wanted = seen || current !== null || quoted !== null;
  useEffect(() => {
    if (!wanted || width === 0) return;
    let cancelled = false;
    // Read by a call after an await: the cleanup may have run while it waited.
    const gone = () => cancelled;
    let textLayer: TextLayer | null = null;
    const turn = drawing.current;
    (async () => {
      await turn;
      if (gone()) return;
      const page = await doc.getPage(n);
      const data = await textOf(n);
      if (gone()) return;
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const container = present(textRef.current);
      container.replaceChildren();
      container.style.setProperty('--total-scale-factor', String(viewport.scale));
      textLayer = new TextLayer({ textContentSource: data.content, container, viewport });
      await textLayer.render();
      if (!gone()) setLayer({ divs: textLayer.textDivs, data });
    })().catch(() => {});
    return () => {
      cancelled = true;
      textLayer?.cancel();
    };
  }, [doc, n, width, wanted, textOf]);

  // Marks page matches (current stronger) and the cited passage.
  useEffect(() => {
    if (!layer) {
      if (current) showPage(present(boxRef.current));
      return;
    }
    const { divs, data } = layer;
    divs.forEach((div, i) => {
      if (div.childElementCount > 0) div.textContent = must(data.runs[i]).str;
    });
    const byItem = planMarks(data.text, data.runs, matches, current, quoted);
    let currentMark: HTMLElement | null = null;
    for (const [item, pieces] of byItem) {
      const str = must(data.runs[item]).str;
      const parts: (string | HTMLElement)[] = [];
      let at = 0;
      for (const p of pieces) {
        parts.push(str.slice(at, p.from));
        const el = document.createElement('mark');
        el.className = `${p.className} ${markClasses[p.className]}`;
        el.textContent = str.slice(p.from, p.to);
        parts.push(el);
        if (p.isCurrent) currentMark ??= el;
        at = p.to;
      }
      parts.push(str.slice(at));
      must(divs[item]).replaceChildren(...parts);
    }
    if (currentMark) centreMark(present(boxRef.current), currentMark);
    if (revealRef.current?.()) revealRef.current = null;
  }, [layer, matches, current, quoted, revealRef]);

  // A citation's jump, once pages above have heights: focus first
  // (announces "Page 5 of 16"), then scroll, corrected. Ringed once drawn.
  // Meanwhile others don't draw, unless the user scrolls away.
  const jumped = useEffectEvent(onJump);
  const landed = useEffectEvent(onLanded);
  useEffect(() => {
    const box = boxRef.current;
    if (cited === null || !box) return;
    jumped();
    // The cited passage is then scrolled into view if the page hides it, unless the user took over.
    box.focus({ preventScroll: true });
    const scroll = scrollToPage(box);
    let cancelled = false;
    // Read by a call after an await: the cleanup may have run while it waited.
    const gone = () => cancelled;
    let fade: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      const ranItsCourse = await scroll.ended;
      if (gone()) return;
      if (ranItsCourse && Math.abs(offTarget(box)) > 1) toTop(box);
      if (!ranItsCourse) landed(true);
      const drew = await painted.current.promise;
      if (gone()) return;
      landed(!ranItsCourse);
      // The passage may be marked only after: a text layer waits for the jump.
      if (ranItsCourse) revealRef.current = revealPassage(box) ? null : () => revealPassage(box);
      if (!drew) return;
      box.classList.add('pdf-page--cited');
      fade = setTimeout(() => box.classList.remove('pdf-page--cited'), RING_MS);
    })();
    return () => {
      cancelled = true;
      scroll.cancel();
      clearTimeout(fade);
      revealRef.current = null;
      box.classList.remove('pdf-page--cited');
    };
  }, [cited, revealRef]);

  return (
    <div
      ref={boxRef}
      className="pdf-page relative w-full overflow-hidden bg-paper outline-3 outline-offset-2 outline-transparent [--scale-round-x:1px] [--scale-round-y:1px] [transition:outline-color_0.8s_ease] focus-visible:outline-cite-ring focus-visible:[transition:none] [&_canvas]:block [&_canvas]:size-full [&.pdf-page--cited]:outline-cite-ring [&.pdf-page--cited]:[transition:none]"
      data-page={n}
      data-quoted={parts}
      role="group"
      aria-label={`Page ${n} of ${total}`}
      tabIndex={-1}
      style={{ aspectRatio: `1 / ${known ?? height}` }}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      <div ref={textRef} className="textLayer" />
    </div>
  );
}

// Text-layer marks (pdfMarks.ts): search yellow, current orange, citation
// opaque orange and underlined (color-blind), multiplied so print stays
// dark. Text stays transparent.
const markClasses: Readonly<Record<string, string>> = {
  'pdf-hit': 'rounded-xs bg-search-hit text-transparent shadow-[0_0_0_2px_var(--color-search-hit)]',
  'pdf-hit pdf-hit--current':
    'rounded-xs bg-search-current text-transparent shadow-[0_0_0_2px_var(--color-search-current)]',
  'pdf-hit pdf-hit--cited':
    'rounded-xs bg-cite-hit text-transparent shadow-[0_0_0_2px_var(--color-cite-hit),0_3px_0_0_var(--color-cite-edge)]',
};
