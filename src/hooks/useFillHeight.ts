import { useLayoutEffect, useRef, useState } from 'react';

/**
 * A column filling to the page bottom (less `bottom` px), for tool panels. Remeasured as the body
 * resizes; at least 480px, so short screens scroll.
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
