import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { REDUCED_MOTION } from './useMediaQuery';

const GLIDE = 'cubic-bezier(.22,1,.36,1)';

/** The button a column grows out of: the one in the rulebook's bar, or the floating Ask AI one for that tab. */
const openerOf = () => document.querySelector<HTMLElement>('[data-helper-opener]');

/** `el` as it would look sitting on `to`, so it can grow out of it or shrink back. */
function at(el: HTMLElement, to: DOMRect) {
  const own = el.getBoundingClientRect();
  const x = to.left + to.width / 2 - own.left - own.width / 2;
  const y = to.top + to.height / 2 - own.top - own.height / 2;
  return `translate(${x}px, ${y}px) scale(${to.width / own.width}, ${to.height / own.height})`;
}

/** Whether anything can move: not without Web Animations, nor for someone who asked for less motion. */
const canLeave = () => typeof Element.prototype.animate === 'function' && !window.matchMedia(REDUCED_MOTION).matches;

/**
 * Grows `panel` out of its button as it opens and shrinks it back as it closes. Returns whether it is still on
 * screen, which outlasts `open` by the way out. With reduced motion, it appears and goes in place.
 */
export function useGrowFrom(panel: RefObject<HTMLElement | null>, open: boolean, on: boolean): boolean {
  // Still on screen after closing, until the way out ends.
  const [leaving, setLeaving] = useState(false);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    setLeaving(!open && on);
  }
  const moved = useRef(open);
  useLayoutEffect(() => {
    const changed = moved.current !== open;
    moved.current = open;
    const el = panel.current;
    if (!changed || !on || !el) return;
    const opener = openerOf()?.getBoundingClientRect();
    if (!opener || !canLeave()) return;
    const small = { transform: at(el, opener), opacity: 0 };
    const full = { transform: 'none', opacity: 1 };
    const motion = el.animate(open ? [small, full] : [full, small], {
      duration: open ? 500 : 300,
      easing: open ? GLIDE : 'cubic-bezier(.5,0,.6,1)',
    });
    if (!open) motion.onfinish = () => setLeaving(false);
    return () => motion.cancel();
  }, [open, on, panel]);
  return open || (leaving && on && canLeave());
}
