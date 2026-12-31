import { useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react';

/** A drag shorter than this is a tap. */
const SLOP = 6;
/** A release past this many px up or down moves the dock a step. */
const STEP = 30;
/** From full height, a drag down this far closes the dock rather than shrinking it. */
const CLOSES_FROM_TALL = 260;

/** Moves the panel under the finger, without a render for each move. */
function move(el: HTMLElement, to: string) {
  el.style.transition = 'none';
  el.style.translate = to;
}

/** Back as React drew it, which it won't write again unless the dock moves a step. */
function settle(el: HTMLElement, was: string) {
  el.style.transition = '';
  el.style.translate = was;
}

interface Dock {
  open: boolean;
  tall: boolean;
  setTall: (tall: boolean) => void;
  onOpen: () => void;
  onClose: () => void;
}

/** Dragging the dock by its handle: up makes it taller or opens it, down shrinks it or closes it. */
export function useDockDrag(panel: RefObject<HTMLElement | null>, { open, tall, setTall, onOpen, onClose }: Dock) {
  const drag = useRef<{ y: number; from: number; dy: number; moved: boolean; was: string } | null>(null);
  // The click that ends a drag isn't a tap on whatever it was dragged by.
  const dragged = useRef(false);

  const onPointerDown = (e: PointerEvent) => {
    const el = panel.current;
    if (!el || e.button !== 0) return;
    dragged.current = false;
    const top = el.getBoundingClientRect().top;
    drag.current = {
      y: e.clientY,
      from: top - (window.innerHeight - el.offsetHeight),
      dy: 0,
      moved: false,
      was: el.style.translate,
    };
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    const el = panel.current;
    if (!d || !el) return;
    d.dy = e.clientY - d.y;
    if (!d.moved && Math.abs(d.dy) < SLOP) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    move(el, `0 ${Math.max(-40, d.from + d.dy)}px`);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    const el = panel.current;
    if (!d || !el || !d.moved) return;
    dragged.current = true;
    settle(el, d.was);
    if (d.dy < -STEP) {
      if (open) setTall(true);
      else onOpen();
    } else if (d.dy > STEP && open) {
      if (tall && d.dy < CLOSES_FROM_TALL) setTall(false);
      else onClose();
    }
  };
  // A mouse that leaves before it has dragged anything has let go of it.
  const onPointerLeave = () => {
    if (drag.current && !drag.current.moved) drag.current = null;
  };
  const onClickCapture = (e: MouseEvent) => {
    if (!dragged.current) return;
    dragged.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave, onClickCapture };
}
