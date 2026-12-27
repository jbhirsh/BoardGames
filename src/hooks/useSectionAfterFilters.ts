import { useEffect, useRef } from 'react';
import type { FilterState } from '../data/types';
import { filterToSearchParams } from '../utils/filterUrl';
import { keepSectionInView } from './useKeepSectionInView';

/**
 * For a dialog that changes the filters. A shrunk list can leave the page past its end, unmovable
 * while locked. Once closed (and unlocked), if the filters changed, brings the section's top under
 * the bar.
 */
export function useSectionAfterFilters(open: boolean, state: FilterState) {
  // The filters as they stood when the dialog opened, while it is open.
  const openedWith = useRef<string | null>(null);
  useEffect(() => {
    const now = filterToSearchParams(state).toString();
    if (open) {
      openedWith.current ??= now;
      return;
    }
    if (openedWith.current === null) return;
    const changed = openedWith.current !== now;
    openedWith.current = null;
    const section = document.getElementById('collection');
    if (changed && section) keepSectionInView(section);
  }, [open, state]);
}
