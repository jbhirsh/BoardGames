import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeywordId } from '../data/types';
import { KW } from '../data/keywords';
import { useFilterDispatch, useItemFilter } from '../context/useFilter';
import KeywordPill from './KeywordPill';
import { gridLayout } from '../utils/keywordGrid';
import { pillShapeClass } from './sharedClasses';

/** The "+N" pill's room: its widest case, "+9". */
const MORE_WIDTH = 34;
const GAP = 4;
/** The room the bubble keeps from the edge of the card that clips it. */
const BUBBLE_EDGE = 8;

/**
 * A card's keywords on one line, the ones the filter has lit first and then
 * the shortest label first, so what doesn't fit and folds into a "+N" pill
 * is only ever the longest, never a keyword being filtered by. Every pill is
 * measured once (they all render first), then as many as fit are kept; the
 * row follows its own width as the card resizes. Where there is no layout
 * (jsdom) or no room to measure, all of them show.
 */
export default function KeywordRow({
  keywords,
  className,
  spread = false,
  tiny = false,
  plain = false,
  grid = false,
}: {
  keywords: readonly KeywordId[];
  className?: string;
  /** From sm: up (at any width with `plain`), the pills share the row's width equally (measured at their own size first). */
  spread?: boolean;
  /** A list row's pills (KeywordPill's `tiny`): not buttons, since the row opens on a tap. */
  tiny?: boolean;
  /** Full-size pills that do nothing when tapped (a tinted header's: the filter isn't theirs to change). */
  plain?: boolean;
  /** A list row's keywords (with `tiny`): two equal columns over at most two rows (gridLayout), a pill too wide for half the row taking a whole one. */
  grid?: boolean;
}) {
  const filter = useItemFilter();
  const dispatch = useFilterDispatch();
  // The keywords the filter has lit first, then the shortest label first. Keyed by content, as a card passes a fresh array each render.
  const key = [...keywords]
    .sort((a, b) => Number(filter.lit.has(b)) - Number(filter.lit.has(a)) || KW[a].length - KW[b].length)
    .join();
  const ordered = useMemo(() => key.split(',').filter(Boolean) as KeywordId[], [key]);
  const rowRef = useRef<HTMLDivElement>(null);
  const widths = useRef<Map<KeywordId, number>>(new Map());
  const [shown, setShown] = useState(ordered.length);
  const [open, setOpen] = useState(false);
  // Grid: the pills that take a whole row.
  const [full, setFull] = useState<ReadonlySet<KeywordId>>(new Set());
  // Grid: the "+N" alone on its row takes the whole of it.
  const [moreFull, setMoreFull] = useState<boolean>();
  // Until the row has had a width to fit to, its pills are kept out of sight: all of them showing for a frame, then folding into "+N", reads as a flash. (Transparent and `inert` (out of the tab order and the accessibility tree), not `invisible`: a visibility change makes every svg, circle and path inside start its own transition, a frame apart under reduced motion, so the icons painted one frame at a time.)
  const [measured, setMeasured] = useState(false);
  // Other keywords: show them all again so they are measured, then fit.
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setShown(ordered.length);
  }
  // A filter change (a pill tapped in this row, say, which may already be first so the order stays) ends the open bubble.
  const [litSeen, setLitSeen] = useState(filter.lit);
  if (litSeen !== filter.lit) {
    setLitSeen(filter.lit);
    setOpen(false);
  }

  useLayoutEffect(() => {
    const row = rowRef.current!;
    const fit = () => {
      // Where the pills share the row equally (from sm: up) each needs the widest label's room; below that each takes its own.
      const first = row.querySelector('[data-kw]');
      const equal = spread && first !== null && getComputedStyle(first).flexGrow === '1';
      // The pills' widths never transition (`transition-none` below): under reduced motion every property gets a 0.01ms transition that still ends a frame late, so measured here (or shot) mid-transition they read as stretched, and the fit changed after first paint.
      row.setAttribute('data-natural', '');
      for (const el of row.querySelectorAll<HTMLElement>('[data-kw]')) {
        const w = el.offsetWidth;
        if (w > 0) widths.current.set(el.dataset.kw as KeywordId, w);
      }
      const style = getComputedStyle(row);
      const room = row.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      row.removeAttribute('data-natural');
      if (room > 0) setMeasured(true);
      if (room <= 0 || ordered.some((k) => !widths.current.has(k))) return setShown(ordered.length);
      if (grid) {
        const laid = gridLayout(
          ordered.map((k) => widths.current.get(k)!),
          (room - GAP) / 2,
        );
        setFull(new Set(ordered.filter((_, i) => laid.full.has(i))));
        setMoreFull(laid.moreFull);
        return setShown(laid.shown);
      }
      const need = (k: number) => {
        const ws = ordered.slice(0, k).map((x) => widths.current.get(x)!);
        return (equal ? k * Math.max(...ws) : ws.reduce((sum, w) => sum + w, 0)) + Math.max(k - 1, 0) * GAP;
      };
      if (need(ordered.length) <= room) return setShown(ordered.length);
      let n = 0;
      for (let k = 1; MORE_WIDTH + GAP + need(k) <= room; k++) n = k;
      setShown(Math.max(n, 0));
    };
    fit();
    // Fitting changes the row it watches, so it waits for the next frame: inside the observer it would end the frame with "ResizeObserver loop completed with undelivered notifications".
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    ro.observe(row);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [ordered, spread, grid]);

  // The bubble hangs from "+N" but never past the card's edge, which clips it: it narrows to the card, and slides right until it fits.
  useLayoutEffect(() => {
    const row = rowRef.current!;
    const more = row.querySelector<HTMLElement>('[data-more]');
    if (!more) return;
    const bubble = more.querySelector<HTMLElement>('[data-bubble]')!;
    const place = () => {
      let clip: HTMLElement | null = row;
      do clip = clip.parentElement;
      while (clip && getComputedStyle(clip).overflowX === 'visible');
      const edge = clip?.getBoundingClientRect();
      if (!edge || edge.width <= 0) return;
      bubble.style.maxWidth = `${edge.width - 2 * BUBBLE_EDGE}px`;
      // The pills are right-aligned in a box as wide as its longest line: the room they take is from the leftmost one.
      const taken = bubble.offsetWidth - Math.min(...Array.from(bubble.children, (c) => (c as HTMLElement).offsetLeft));
      const rightEdge = Math.min(
        Math.max(more.getBoundingClientRect().right + GAP, edge.left + BUBBLE_EDGE + taken),
        edge.right - BUBBLE_EDGE,
      );
      bubble.style.right = `${more.getBoundingClientRect().right - rightEdge}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(row);
    return () => ro.disconnect();
  }, [shown, ordered]);

  // Touch: a tap on "+N" opens the bubble, a tap anywhere else closes it. Hover opens it with a mouse.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!rowRef.current!.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const hidden = ordered.slice(shown);
  // The whole card or row opens a sheet through the title's overlay, so "+N" sits above it and keeps the tap.
  // The "+N" is a wrapper holding the button and, beside it, the bubble of pills (themselves buttons, so not inside it): hovering either keeps the bubble open.
  const moreWrap = `${grid ? `w-full ${moreFull ? 'col-span-2' : ''}` : 'shrink-0'} group/more relative z-10 inline-flex`;
  const morePill = `${grid ? 'w-full justify-center' : ''} relative inline-flex cursor-pointer items-center before:absolute before:content-[''] max-sm:before:-inset-x-2.5 max-sm:before:-inset-y-[13px] ${tiny ? 'h-6 rounded-md border px-1.75' : pillShapeClass} border-tag-border bg-transparent text-[12px] text-text2 [transition:background_0.15s,color_0.15s,border-color_0.15s] can-hover:group-hover/more:border-blue-tint/30 can-hover:group-hover/more:bg-blue-bg can-hover:group-hover/more:text-blue`;

  return (
    <div
      ref={rowRef}
      data-open={open || undefined}
      inert={!measured}
      className={`card-kw group/kw group/pinned relative ${grid ? 'grid grid-cols-2' : 'flex flex-nowrap'} items-start gap-1 transition-none data-open:z-30 can-hover:has-[button:hover]:z-30 ${measured ? '' : 'opacity-0'} ${className ?? ''}`}
    >
      {ordered.slice(0, shown).map((kw) => (
        <span
          key={kw}
          data-kw={kw}
          className={`inline-flex ${grid ? `w-full *:w-full *:max-w-none group-data-natural/kw:w-auto group-data-natural/kw:justify-self-start group-data-natural/kw:*:w-auto ${full.has(kw) ? 'col-span-2 group-data-natural/kw:col-span-1' : ''}` : ''} ${spread ? (plain ? 'flex-1 shrink-0 transition-none *:w-full *:max-w-none *:transition-none group-data-natural/kw:flex-none group-data-natural/kw:*:w-auto group-data-natural/kw:*:max-w-32' : 'shrink-0 transition-none sm:flex-1 sm:*:w-full sm:*:max-w-none sm:group-data-natural/kw:flex-none sm:group-data-natural/kw:*:w-auto sm:group-data-natural/kw:*:max-w-32') : 'shrink-0'}`}
        >
          <KeywordPill
            keyword={kw}
            active={!plain && filter.lit.has(kw)}
            tiny={tiny}
            onClick={plain ? undefined : () => dispatch({ type: 'TOGGLE_KEYWORD', payload: kw })}
          />
        </span>
      ))}
      {hidden.length > 0 && (
        <span data-more="" className={moreWrap}>
          <button
            type="button"
            aria-label={`${hidden.length} more: ${hidden.map((k) => KW[k]).join(', ')}`}
            aria-expanded={open}
            className={morePill}
            data-lint-ok={
              tiny
                ? 'tap-area: Jess 2026-12-22 accepted keeping the small +1 on list rows, as a 44px one would make every row taller'
                : undefined
            }
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
          >
            +{hidden.length}
          </button>
          <span
            data-bubble=""
            className="pointer-events-none absolute -right-1 bottom-[calc(100%+6px)] z-30 flex w-max max-w-62.5 flex-wrap justify-end gap-1 group-data-open/pinned:pointer-events-auto before:absolute before:inset-x-0 before:top-full before:h-2 before:content-[''] can-hover:group-hover/more:pointer-events-auto"
          >
            {hidden.map((k, i) => (
              <span
                key={k}
                style={{ transitionDelay: `${i * 30}ms` }}
                className="origin-bottom-right translate-y-1 scale-90 rounded-[20px] bg-surface opacity-0 shadow-(--shadow-md) [transition:opacity_0.16s,transform_0.2s_cubic-bezier(.2,.9,.3,1.2)] group-data-open/pinned:translate-y-0 group-data-open/pinned:scale-100 group-data-open/pinned:opacity-100 can-hover:group-hover/more:translate-y-0 can-hover:group-hover/more:scale-100 can-hover:group-hover/more:opacity-100"
              >
                <KeywordPill
                  keyword={k}
                  tiny={tiny}
                  active={!plain && filter.lit.has(k)}
                  onClick={plain ? undefined : () => dispatch({ type: 'TOGGLE_KEYWORD', payload: k })}
                />
              </span>
            ))}
          </span>
        </span>
      )}
    </div>
  );
}
