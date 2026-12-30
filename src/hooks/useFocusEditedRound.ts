import { useEffect, type RefObject } from 'react';
import { present } from '../../shared/must';

/** Brings a pad's title into view, focused, as an earlier round opens to be edited. */
export function useFocusEditedRound(editing: number | null, titleRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (editing === null) return;
    (present(titleRef.current) as Partial<Element>).scrollIntoView?.({ block: 'start' });
    present(titleRef.current).focus({ preventScroll: true });
  }, [editing, titleRef]);
}
