import { useLayoutEffect, useRef, useState } from 'react';

/**
 * A column that fills the screen from where it starts down to the page's
 * bottom (less `bottom` px), so a tool's panel takes the space between its
 * controls and the buttons at the bottom of the phone (the table timer, the
 * first-player picker). Measured as the page's body changes size, as the
 * header above it can (a loading header, a wrapped title), and never
 * shorter than 480px, so a short screen scrolls instead of squashing it.
 */
export function useFillHeight(bottom = 46) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | undefined>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(Math.max(480, Math.round(window.innerHeight - top - bottom)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    // The window's height moves without the body's when Safari's toolbar
    // folds away or the phone turns.
    window.addEventListener('resize', measure);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [bottom]);
  return { ref, height };
}
