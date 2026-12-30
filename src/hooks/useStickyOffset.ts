import { useEffect, type RefObject } from 'react';
import { must } from '../../shared/must.ts';

/**
 * Publishes the sticky header's height as `--thead-top` for the table head. Measures the border box
 * (contentRect was ~17px short) of the whole wrapper, counting the tag row.
 */
export function useStickyOffset(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Next frame: restyling inside the observer can raise "ResizeObserver loop completed with undelivered
    // notifications".
    let frame = 0;
    const ro = new ResizeObserver(([entry]) => {
      const height =
        (must(entry) as Partial<ResizeObserverEntry>).borderBoxSize?.[0]?.blockSize ??
        must(entry).target.getBoundingClientRect().height;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => document.documentElement.style.setProperty('--thead-top', `${height}px`));
    });

    ro.observe(el, { box: 'border-box' });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [ref]);
}
