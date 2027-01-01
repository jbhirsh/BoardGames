import { useEffect } from 'react';

/**
 * Holds the page still under modals. The body is never pinned, as iOS Safari then opens its
 * toolbar and the page jumps. iOS ignores hidden overflow, so touch drags are stopped too.
 */
let locks = 0;
let restore: (() => void) | null = null;

/** Lets the page go early, for links navigating away while the modal stays open. No-op unlocked. */
export function releaseScrollLock() {
  restore?.();
  restore = null;
}

/** Whether one box can still scroll the way the finger moves it. */
function hasRoom(el: Element, upright: boolean, by: number): boolean {
  const style = getComputedStyle(el);
  if (!/auto|scroll/.test(upright ? style.overflowY : style.overflowX)) return false;
  const at = upright ? el.scrollTop : el.scrollLeft;
  const room = upright ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
  // A finger moving down or right goes back toward the start.
  return by > 0 ? at > 0 : at < room - 1;
}

/** Whether a box under the finger can still scroll the way the finger moves it. */
function canScroll(target: EventTarget | null, dx: number, dy: number): boolean {
  const upright = Math.abs(dy) >= Math.abs(dx);
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (hasRoom(el, upright, upright ? dy : dx)) return true;
  }
  return false;
}

/** Stops the touch drags that would move the page. Returns what lets them go. */
function holdTouches(): () => void {
  let x = 0;
  let y = 0;
  const start = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    x = touch.clientX;
    y = touch.clientY;
  };
  const move = (e: TouchEvent) => {
    const touch = e.touches[0];
    // Two fingers are a zoom, and a zoomed page still pans.
    if (!touch || e.touches.length > 1 || (window.visualViewport?.scale ?? 1) > 1) return;
    const dx = touch.clientX - x;
    const dy = touch.clientY - y;
    x = touch.clientX;
    y = touch.clientY;
    if (e.cancelable && !canScroll(e.target, dx, dy)) e.preventDefault();
  };
  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  return () => {
    document.removeEventListener('touchstart', start);
    document.removeEventListener('touchmove', move);
  };
}

export function useScrollLock(open: boolean) {
  useEffect(() => {
    if (!open) return;
    if (locks++ === 0) {
      const scrollY = window.scrollY;
      const root = document.documentElement;
      // The scrollbar goes with the lock; keep body width so text doesn't re-wrap.
      const bar = window.innerWidth - root.clientWidth;
      const { overflow } = root.style;
      const { width } = document.body.style;
      root.style.overflow = 'hidden';
      if (bar > 0) document.body.style.width = `calc(100% - ${bar}px)`;
      const free = holdTouches();
      restore = () => {
        root.style.overflow = overflow;
        document.body.style.width = width;
        free();
        // 'instant' is required: the legacy two-arg form resolves to 'auto',
        // which inherits html{scroll-behavior:smooth} and glides on dismiss.
        window.scrollTo({ top: scrollY, behavior: 'instant' });
      };
    }
    return () => {
      if (--locks === 0) restore?.();
    };
  }, [open]);
}
