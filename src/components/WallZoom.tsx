import { useLayoutEffect, useRef } from 'react';
import { must, present } from '../../shared/must.ts';
import { REDUCED_MOTION } from '../hooks/useMediaQuery';
import { WALL, type AzulWall } from '../utils/azulWall';
import { EASE, OPEN_MS, SHUT_MS } from './growPopup';
import SheetFrame, { SheetClose } from './SheetFrame';
import WallSpaceTile from './WallSpaceTile';

/** The pop-up's place and clip when it sits on the small wall: its own wall laid over that one. */
function onto(panel: HTMLElement, wall: Element, small: DOMRect): Keyframe {
  const p = panel.getBoundingClientRect();
  const w = wall.getBoundingClientRect();
  const scale = small.width / w.width;
  const [top, left] = [w.top - p.top, w.left - p.left];
  return {
    transform: `translate(${small.left - p.left - scale * left}px, ${small.top - p.top - scale * top}px) scale(${scale})`,
    clipPath: `inset(${top}px ${p.width - left - w.width}px ${p.height - top - w.height}px ${left}px round 8px)`,
  };
}

const FULL = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 16px)' };

/** Moves the pop-up holding `grid` out of the small wall `from`, or back. Null where it shouldn't move. */
function move(grid: Element, from: Element, open: boolean): Animation | null {
  const panel = present(grid.closest<HTMLElement>('[role="dialog"]'));
  // Not every browser, and no test one, has `animate`.
  if (!('animate' in panel) || window.matchMedia(REDUCED_MOTION).matches) return null;
  const small = onto(panel, grid, from.getBoundingClientRect());
  panel.style.transformOrigin = '0 0';
  const time = { duration: open ? OPEN_MS : SHUT_MS, easing: EASE, fill: 'both' } as const;
  // The dimmed page behind, which SheetFrame draws beside the panel.
  present(panel.previousElementSibling).animate({ opacity: open ? [0, 1] : [1, 0] }, time);
  return panel.animate(open ? [small, FULL] : [FULL, small], time);
}

/**
 * A round's small wall, large. It grows out of the sheet's picture (`from`) and goes back into it.
 * It moves as a game's pop-up does out of its cover (growPopup).
 */
export default function WallZoom({
  wall,
  title,
  from,
  onClose,
}: {
  wall: AzulWall;
  /** "Ana, round 1". */
  title: string;
  from: Element;
  onClose: () => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);

  useLayoutEffect(() => {
    const growing = move(present(grid.current), from, true);
    // Left filled, it would clip the panel's shadow.
    growing?.finished.then(
      () => growing.cancel(),
      () => undefined,
    );
  }, [from]);

  const close = () => {
    if (leaving.current) return;
    const shrinking = move(present(grid.current), from, false);
    if (!shrinking) {
      onClose();
      return;
    }
    leaving.current = true;
    void shrinking.finished.then(onClose, onClose);
  };

  const tiled = (row: number, col: number) => must(must(wall[row])[col]);

  return (
    <SheetFrame bare centered label={title} onClose={close} className="gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-[16px] font-semibold wrap-break-word text-dark">{title}</h2>
        <SheetClose label="Close" onClick={close} />
      </div>
      <div ref={grid} className="grid grid-cols-5 gap-2" role="img" aria-label={`${title}: the wall`}>
        {WALL.flatMap((colors, row) =>
          colors.map((color, col) => (
            <span
              key={`${row}${color}`}
              data-tiled={tiled(row, col) || undefined}
              className={`grid aspect-square place-items-center rounded-lg ${tiled(row, col) ? '' : 'bg-bg2'}`}
            >
              <WallSpaceTile color={color} tiled={tiled(row, col)} />
            </span>
          )),
        )}
      </div>
    </SheetFrame>
  );
}
