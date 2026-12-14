import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useModalSheet } from './useModalSheet';

/** A release past this many px, or a quick flick past 30, closes the sheet. */
const CLOSE_DISTANCE = 90;
const FLICK_SPEED = 0.5;
/** A wheel pull past this many px closes the sheet; it settles this long (ms) after the last wheel event. */
const WHEEL_CLOSE = 550;
const WHEEL_SETTLE = 140;
/** Only ends a hang: the exit takes .2s, so this is never the normal way out. */
const LEAVE_GUARD = 600;

/** The blurred backdrop fades as the sheet leaves, however it was sent away (a swipe, a wheel pull, a tap). */
const sendAway = (el: HTMLElement, ease: 'ease-in' | 'ease-out') => {
  // A phone's sheet slides down off the screen; the centred dialog from sm: up has nowhere to slide to, so it dissolves.
  if (window.matchMedia('(max-width: 768px)').matches) {
    el.style.transition = `transform .2s ${ease}`;
    el.style.transform = 'translateY(110%)';
  } else {
    el.style.transition = 'opacity .2s ease-out';
    el.style.opacity = '0';
  }
  fadeBackdrop(el);
};

const fadeBackdrop = (el: HTMLElement) => {
  const backdrop = el.previousElementSibling as HTMLElement | null;
  if (!backdrop) return;
  backdrop.style.transition = 'opacity .2s ease-out';
  backdrop.style.opacity = '0';
};

/** A press on one of these is the control's own, never the start of a drag of the sheet. */
const NOT_A_GRAB =
  'a,button,input,textarea,select,label,summary,[role=button],[role=radio],[role=checkbox],[contenteditable]';

/**
 * How a bottom sheet or pop-up is dismissed by hand, the same for every one
 * (CardPopup, SheetFrame): a swipe down on a phone, a mouse drag, a wheel or
 * trackpad pulled past the top, and a tap or Escape all slide it away (a
 * centred dialog from sm: up dissolves) before `onClose` runs. `animated: false`
 * leaves a tap and Escape closing at once (a sheet whose X is instant); `drag: false`
 * is for a sheet that scrolls itself and has no handle. The panel takes
 * `panelRef`/`modalRef` and the handlers returned here; its scroller takes
 * `scrollRef` and `data-sheet-scroll`, and a grab handle `data-sheet-grab`,
 * which drags even when the body is scrolled.
 */
export function useSheetDismiss(onClose: () => void, { animated = true, drag: draggable = true } = {}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const leaving = useRef(false);
  const guard = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(guard.current), []);
  // The sheet is on its way out: closes on the panel's own transitionend, or, if
  // that never comes (a transition cancelled by a late touch or wheel event
  // leaves none), this hang guard, so the fade can't linger.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const leave = useCallback((el: HTMLElement, ease: 'ease-in' | 'ease-out') => {
    leaving.current = true;
    sendAway(el, ease);
    guard.current = setTimeout(() => closeRef.current(), LEAVE_GUARD);
  }, []);
  // Every way of closing slides the sheet away and fades the blurred backdrop
  // out first (onTransitionEnd then unmounts): taking a blurred layer off in
  // one frame made the page behind seem to reload in Safari.
  const animClose = () => {
    const el = panelRef.current;
    if (leaving.current || !el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    for (const a of el.getAnimations()) a.cancel();
    el.style.animation = 'none';
    leave(el, 'ease-in');
  };
  const ref = useModalSheet(animated ? animClose : onClose);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const move = (dy: number) => {
    const el = panelRef.current;
    if (!el || leaving.current) return;
    el.style.animation = 'none';
    el.style.transition = 'none';
    el.style.transform = `translateY(${Math.max(0, dy)}px)`;
  };
  const release = () => {
    const d = drag.current;
    drag.current = null;
    const el = panelRef.current;
    if (!d || !el || leaving.current) return;
    const fast = d.dy / Math.max(1, performance.now() - d.t) > FLICK_SPEED;
    if (d.dy > CLOSE_DISTANCE || (fast && d.dy > 30)) {
      leave(el, 'ease-out');
    } else {
      el.style.transition = 'transform .2s ease-out';
      el.style.transform = '';
    }
  };
  const mouseDrag = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (!draggable || e.pointerType !== 'mouse') return;
      // A sheet opened over this one is portalled out of it in the page but is still its React child, so its presses bubble here: they are its own, never a drag of this sheet (which would capture the pointer and swallow the click on the upper sheet's backdrop).
      if (!e.currentTarget.contains(e.target as Node)) return;
      const scroller = e.currentTarget.querySelector<HTMLElement>('[data-sheet-scroll]');
      const inHead = !!(e.target as HTMLElement).closest('[data-sheet-grab]');
      if (!inHead && scroller && scroller.scrollTop > 0) return;
      if ((e.target as HTMLElement).closest(NOT_A_GRAB)) return;
      drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (!drag.current) return;
      drag.current.dy = e.clientY - drag.current.y;
      move(drag.current.dy);
    },
    onPointerUp: release,
    onPointerCancel: release,
  };
  useEffect(() => {
    const el = panelRef.current;
    if (!el || !draggable) return;
    const scroller = el.querySelector<HTMLElement>('[data-sheet-scroll]');
    let on = false;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || (e.target as HTMLElement).closest(NOT_A_GRAB)) return;
      const grab = !!(e.target as HTMLElement).closest('[data-sheet-grab]');
      if (!grab && scroller && scroller.scrollTop > 0) return;
      drag.current = { y: t.clientY, t: performance.now(), dy: 0 };
      on = false;
    };
    const moveTouch = (e: TouchEvent) => {
      const d = drag.current;
      const t = e.touches[0];
      if (!d || !t) return;
      d.dy = t.clientY - d.y;
      if (d.dy > 6) {
        on = true;
        e.preventDefault();
        move(d.dy);
      } else if (d.dy < -6 && !on) drag.current = null;
    };
    const end = () => {
      if (on) release();
      else drag.current = null;
      on = false;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', moveTouch, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', moveTouch);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [draggable]);

  // A trackpad or wheel at the top: scrolling on up drags the sheet down and
  // closes it past WHEEL_CLOSE, as a swipe does on a phone. Momentum (a flick
  // keeps sending shrinking deltas after the finger lifts) is told from a
  // finger still pulling (deltas that hold or grow): a pull starts only on an
  // event not smaller than the one before.
  useEffect(() => {
    const el = panelRef.current;
    const sc = scrollRef.current;
    if (!el || !sc) return;
    let pulled = 0;
    let prev = Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      if (pulled > WHEEL_CLOSE) {
        leave(el, 'ease-out');
      } else {
        el.style.transition = 'transform .2s ease-out';
        el.style.transform = '';
      }
      pulled = 0;
    };
    const wheel = (e: WheelEvent) => {
      // Momentum keeps sending wheel events after the sheet is sent away; they must not pull it back.
      if (leaving.current) {
        e.preventDefault();
        return;
      }
      const mag = Math.abs(e.deltaY);
      const fading = mag < prev;
      prev = mag;
      if (e.deltaY >= 0 && pulled === 0) return;
      if (pulled === 0 && (sc.scrollTop > 0 || fading)) return;
      e.preventDefault();
      pulled = Math.max(0, pulled - e.deltaY * 0.5);
      el.style.animation = 'none';
      el.style.transition = 'none';
      el.style.transform = `translateY(${pulled}px)`;
      clearTimeout(timer);
      timer = setTimeout(settle, WHEEL_SETTLE);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
      clearTimeout(timer);
    };
  }, [leave]);

  return {
    modalRef: ref,
    panelRef,
    scrollRef,
    animClose,
    mouseDrag,
    onTransitionEnd: (e: { target: EventTarget; currentTarget: EventTarget }) =>
      leaving.current && e.target === e.currentTarget && (clearTimeout(guard.current), onClose()),
  };
}
