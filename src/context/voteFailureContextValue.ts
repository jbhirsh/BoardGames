import { createContext } from 'react';

/**
 * A failed wishlist vote, for an open pop-up to say itself. Its Tab cycle and `aria-modal` shut out
 * the list's floating line. The pop-up puts `popupRef` on the line's place, so the list drops its own meanwhile.
 */
export const VoteFailureContext = createContext<{
  failed: boolean;
  retry: () => void;
  popupRef: (node: HTMLElement | null) => void;
} | null>(null);
