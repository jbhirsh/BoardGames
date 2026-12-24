import { useCallback, useEffect, useRef } from 'react';
import { useModalSheet } from './useModalSheet';

/** A release past this many px, or a quick flick past 30, closes the sheet. */
const CLOSE_DISTANCE = 90;
const FLICK_SPEED = 0.5;
/** Only ends a hang: the exit takes .2s, so this is never the normal way out. */
const LEAVE_GUARD = 600;

/** The blurred backdrop fades as the sheet leaves, however it was sent away (a swipe, a tap). */
const sendAway = (el: HTMLElement, ease: 'ease-in' | 'ease-out') => {
  // Phone sheets slide down; desktop dialogs dissolve.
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
 * Shared manual dismissal (CardPopup, SheetFrame): swipe down, tap or Escape animate before
 * `onClose`. Mouse drags and wheel never close. `animated: false`: taps and Escape close instantly.
 * `drag: false` for self-scrolling sheets. Spread handlers on the panel; scroller takes
 * `scrollRef`, `data-sheet-scroll`; handle `data-sheet-grab`.
 */
export function useSheetDismiss(onClose: () => void, { animated = true, drag: draggable = true } = {}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const leaving = useRef(false);
  const guard = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(guard.current), []);
  // Closes on the panel's transitionend, or this hang guard if a cancelled transition never fires
  // it.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const leave = useCallback((el: HTMLElement, ease: 'ease-in' | 'ease-out') => {
    leaving.current = true;
    sendAway(el, ease);
    guard.current = setTimeout(() => closeRef.current(), LEAVE_GUARD);
  }, []);
  // Fade the blurred backdrop before unmounting; removing it in one frame looked like a Safari
  // reload.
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

  return {
    modalRef: ref,
    panelRef,
    scrollRef,
    animClose,
    onTransitionEnd: (e: { target: EventTarget; currentTarget: EventTarget }) =>
      leaving.current && e.target === e.currentTarget && (clearTimeout(guard.current), onClose()),
  };
}
