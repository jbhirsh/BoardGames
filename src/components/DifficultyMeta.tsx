import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Filterable } from '../data/types';
import { difficultyOf } from '../utils/difficulty';
import { GaugeIcon } from './Icons';
import { metaClass } from './sharedClasses';

const LEVEL_CLASS: Record<string, string> = { Light: 'text-ok-fg', Medium: 'text-gold', Heavy: 'text-error-fg' };
const LEVELS = ['Light', 'Medium', 'Heavy'];

/**
 * How hard a game is to learn, beside its players and time on a card or in
 * a list of the games inside one: "Medium"; nothing when it isn't known.
 * (BoardGameGeek's weight comes in the same answer as the games.)
 */
export default function DifficultyMeta({
  item,
  bars = false,
  labelled = false,
}: {
  item: Pick<Filterable, 'weight' | 'subgames'>;
  /** A card's icon-only form: three signal bars lit to the level, in its colour (a deck shows its two ends); the words and score are the tooltip and the screen reader's, so a tight line never wraps for them. */
  bars?: boolean;
  /** With `bars`, for a pop-up with room: the level and score are written beside the bars, so nothing waits on a hover. */
  labelled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // A mouse over it shows the words whatever the page thinks the device can do (a phone-sized window with a mouse); a finger's tap pins them.
  const [hover, setHover] = useState(false);
  // Which edge the bubble hangs from: the icon's right one past the page's middle, so it never runs off the screen.
  const [end, setEnd] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  // A labelled pill that would wrap onto a line of its own shrinks to its bars, the level then a hover or a tap away like a card's.
  const [compact, setCompact] = useState(false);
  const full = difficultyOf(item);
  useLayoutEffect(() => {
    const el = box.current;
    const label = word.current;
    const row = el?.parentElement;
    if (!labelled || !el || !label || !row) return;
    const fit = () => {
      label.hidden = false;
      const before = el.previousElementSibling as HTMLElement | null;
      const wraps = !!before && el.offsetTop - before.offsetTop >= 4;
      label.hidden = wraps;
      setCompact(wraps);
    };
    fit();
    // Fitting reflows the row it watches, so it waits for the next frame: inside the observer it would end the frame with "ResizeObserver loop completed with undelivered notifications".
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    ro.observe(row);
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [labelled, full]);
  const still = labelled && !compact;
  // A tap pins the words open (a hover needs a mouse); a tap elsewhere closes them.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  if (!full) return null;
  // The level alone: a score like 2.3 means little to most people, so it is left out of what is shown and read.
  const label = full.split(' · ')[0] ?? full;
  if (bars) {
    const ends = label.split('–');
    return (
      <span
        ref={box}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setHover(true);
          setEnd((box.current?.getBoundingClientRect().left ?? 0) > window.innerWidth / 2);
        }}
        data-open={open || undefined}
        data-hover={hover || undefined}
        role={still ? undefined : 'button'}
        tabIndex={still ? undefined : 0}
        onClick={
          still
            ? undefined
            : (e) => {
                e.stopPropagation();
                setEnd((box.current?.getBoundingClientRect().left ?? 0) > window.innerWidth / 2);
                setOpen(!open);
              }
        }
        onKeyDown={
          still
            ? undefined
            : (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setOpen(!open);
                }
              }
        }
        className={`${metaClass} group/diff relative z-10 gap-0.5 data-open:z-30 can-hover:hover:z-30 ${still ? '' : "cursor-pointer max-sm:after:absolute max-sm:after:-inset-4 max-sm:after:content-['']"}`}
      >
        <span className="sr-only">
          Difficulty: {label}
          {labelled ? ' to learn' : ''}
        </span>
        {!still && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-full z-30 mt-1.5 ${end ? 'right-0' : 'left-0'} hidden rounded-control border border-border ${labelled ? 'bg-black/85 text-on-fill' : 'bg-surface text-text'} px-3 py-2.5 text-[14px] font-semibold whitespace-nowrap shadow-(--shadow-lg) group-data-hover/diff:block group-data-open/diff:block can-hover:group-hover/diff:block`}
          >
            {label}
          </span>
        )}
        {ends.map((w, i) => (
          <span key={w} className={`inline-flex items-center gap-0.5 ${LEVEL_CLASS[w] ?? ''}`} aria-hidden="true">
            {i > 0 && <span className="text-text3">–</span>}
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
              {[0, 1, 2].map((b) => (
                <rect
                  key={b}
                  x={1 + b * 4.5}
                  y={12 - (b + 1) * 3.5}
                  width="3"
                  height={(b + 1) * 3.5}
                  rx="1"
                  opacity={b <= LEVELS.indexOf(w) ? 1 : 0.55}
                />
              ))}
            </svg>
          </span>
        ))}
        {labelled && (
          <span ref={word} aria-hidden="true" className="ml-1">
            {label}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className={metaClass}>
      <GaugeIcon /> <span className="sr-only">Difficulty: </span>
      {label}
    </span>
  );
}
