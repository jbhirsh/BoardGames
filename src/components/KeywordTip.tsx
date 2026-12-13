import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { KW, KW_HINT } from '../data/keywords';
import { KeywordIcon } from './KeywordIcon';
import type { KeywordId } from '../data/types';

const WIDTH = 252;
const GAP = 8;
const EDGE = 12;

/**
 * The card that says what a keyword means: its icon, its name and one line,
 * floating above the tile it belongs to (below when there is no room). It is
 * on the body with fixed positioning, above the sheet (z-1000), as Popover is, so the sheet's scroll
 * area can't clip it, and it takes no pointer, so it never covers a tile.
 */
export default function KeywordTip({ id, anchor, tipId }: { id: KeywordId; anchor: HTMLElement; tipId: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE);
    const height = ref.current!.offsetHeight;
    const above = r.top - GAP - height;
    setPos({
      top: above >= EDGE ? above : r.bottom + GAP,
      left: Math.max(EDGE, Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - EDGE)),
      width,
    });
  }, [anchor]);
  return createPortal(
    <div
      ref={ref}
      id={tipId}
      role="tooltip"
      style={pos}
      className="pointer-events-none fixed z-1100 flex animate-pop-in items-center gap-2.5 rounded-[20px] border border-border bg-surface px-3.5 py-3 shadow-(--shadow-md)"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-blue-bg text-blue">
        <KeywordIcon keyword={id} />
      </span>
      <span className="min-w-0">
        <b className="block text-[14px] leading-4 font-semibold text-text">{KW[id]}</b>
        <span className="mt-0.5 block text-[12px] leading-4 text-text2">{KW_HINT[id]}</span>
      </span>
    </div>,
    document.body,
  );
}
