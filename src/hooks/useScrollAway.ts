import { useEffect, useEffectEvent, type RefObject } from 'react';

/** Scrolling the rules further than this drops the dock. */
const AWAY = 24;
/** How long after a touch, wheel or key a scroll still counts as the visitor's (momentum keeps it going). */
const GESTURE = 800;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/**
 * Calls `onAway` once the visitor's own touch, wheel or keys scroll the page, or a box in it, past AWAY. A scroll the
 * page makes itself (a page jump, a saved attempt) doesn't count, nor one inside `within`.
 */
export function useScrollAway(on: boolean, within: RefObject<HTMLElement | null>, onAway: () => void) {
  const away = useEffectEvent(onAway);
  useEffect(() => {
    if (!on) return;
    let until = 0;
    const starts = new Map<EventTarget, number>();
    // The panel itself, or anything open over the page, such as a sheet.
    const inside = (target: EventTarget | null) =>
      (target instanceof Node && within.current?.contains(target) === true) ||
      document.querySelector('[aria-modal="true"]') !== null;
    const at = (target: EventTarget) => (target instanceof Element ? target.scrollTop : window.scrollY);
    const gesture = (e: Event) => {
      if (inside(e.target) || (e instanceof KeyboardEvent && !SCROLL_KEYS.has(e.key))) return;
      if (performance.now() > until) starts.clear();
      until = performance.now() + GESTURE;
      // Where each was before it moved: the page now, a box when it first scrolls.
      if (!starts.has(document)) starts.set(document, window.scrollY);
    };
    const scroll = (e: Event) => {
      const target = e.target;
      if (!target || inside(target) || performance.now() > until) return;
      until = performance.now() + GESTURE;
      const from = starts.get(target);
      if (from === undefined) starts.set(target, at(target));
      else if (Math.abs(at(target) - from) > AWAY) away();
    };
    const kinds = ['touchstart', 'touchmove', 'wheel', 'keydown'] as const;
    for (const kind of kinds) window.addEventListener(kind, gesture, { capture: true, passive: true });
    window.addEventListener('scroll', scroll, { capture: true, passive: true });
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, gesture, { capture: true });
      window.removeEventListener('scroll', scroll, { capture: true });
    };
  }, [on, within]);
}
