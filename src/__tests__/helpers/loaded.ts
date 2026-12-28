import { act } from '@testing-library/react';

/**
 * Waits for `code`, a part the page loads on demand, and for React to show it. React holds a loaded
 * part back until 300 ms after its placeholder showed, except inside `act`.
 */
export const loaded = (code: Promise<unknown>) =>
  act(async () => {
    await code.catch(() => {});
    // the page's own import of it settles in this turn too
    await new Promise<void>((next) => setTimeout(next, 0));
  });
