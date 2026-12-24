import { useLayoutEffect, useRef, useState } from 'react';
import type { Filterable } from '../data/types';
import { difficultyOf } from '../utils/difficulty';
import { GaugeIcon } from './Icons';
import { metaClass } from './sharedClasses';

const LEVEL_CLASS: Record<string, string> = { Light: 'text-ok-fg', Medium: 'text-gold', Heavy: 'text-error-fg' };
const LEVELS = ['Light', 'Medium', 'Heavy'];

/**
 * Learning difficulty on cards and inner lists ("Medium"), if known.
 * (BGG's weight comes with the games.)
 */
export default function DifficultyMeta({
  item,
  bars = false,
  labelled = false,
}: {
  item: Pick<Filterable, 'weight' | 'subgames'>;
  /** Card form: three lit bars in level color (decks: both ends), words in tooltip and screen reader. */
  bars?: boolean;
  /** With `bars` (roomy pop-ups): level and score beside bars, no hover needed. */
  labelled?: boolean;
}) {
  // From sm:, mouse hover shows words on card and table bars; phones and taps show none. Shrunk labelled pills get one
  // too.
  const [hover, setHover] = useState(false);
  // The bubble hangs from the icon's right past mid-page, staying on screen.
  const [end, setEnd] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  // A labelled pill that would wrap shrinks to bars, level on hover.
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
    // Fitting reflows the watched row, so next frame, avoiding "ResizeObserver loop" errors.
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
  if (!full) return null;
  // Level only: scores like 2.3 mean little to most.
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
        data-hover={hover || undefined}
        className={`${metaClass} group/diff relative z-10 gap-1 can-hover:hover:z-30`}
      >
        <span className="sr-only">
          Difficulty: {label}
          {labelled ? ' to learn' : ''}
        </span>
        {!still && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-full z-30 mt-2 ${end ? 'right-0' : 'left-0'} hidden rounded-control border border-border ${labelled ? 'bg-black/85 text-on-fill' : 'bg-surface text-text'} px-3 py-2.5 text-[14px] font-semibold whitespace-nowrap shadow-(--shadow-lg) ${labelled ? 'group-data-hover/diff:block can-hover:group-hover/diff:block' : 'sm:group-data-hover/diff:block can-hover:sm:group-hover/diff:block'}`}
          >
            {label}
          </span>
        )}
        {ends.map((w, i) => (
          <span key={w} className={`inline-flex items-center gap-1 ${LEVEL_CLASS[w] ?? ''}`} aria-hidden="true">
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
