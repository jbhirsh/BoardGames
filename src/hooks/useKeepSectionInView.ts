import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useFilter } from '../context/useFilter';
import type { FilterState } from '../data/types';

/**
 * Scrolls a section's top back under the sticky header. Measured here, since `--thead-top`
 * (ResizeObserver) lags a frame after the tag row changes. The header is found by data attribute.
 */
export function keepSectionInView(section: HTMLElement) {
  const header = document.querySelector<HTMLElement>('[data-sticky-header]');
  const headerHeight = header?.offsetHeight ?? 0;
  const sectionTop = section.getBoundingClientRect().top;
  if (sectionTop < headerHeight) {
    const targetY = window.scrollY + sectionTop - headerHeight;
    window.scrollTo({ top: Math.max(0, targetY), behavior: 'instant' });
  }
}

/**
 * A section's content key: all filter fields but view, so new fields count and grid/table switches
 * don't scroll. By value, keywords sorted.
 */
export const contentsKey = (state: FilterState) =>
  JSON.stringify({ ...state, keywords: [...state.keywords].sort(), view: null });

/**
 * A shrinking section can leave its header hidden under the filter bar; scroll it back. Skips first
 * render and inactive sections (no geometry). A layout effect, so a glide's new picture is taken scrolled.
 */
export function useKeepSectionInView(sectionRef: RefObject<HTMLElement | null>, active = true) {
  const { state } = useFilter();
  const contents = contentsKey(state);
  const isFirstRender = useRef(true);

  useLayoutEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (!active) return;
    const section = sectionRef.current;
    if (section) keepSectionInView(section);
  }, [active, sectionRef, contents]);
}
