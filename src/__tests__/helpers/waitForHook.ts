import { waitFor } from '@testing-library/react';

/**
 * `waitFor` for a hook, a request sent or focus moving. None changes the page, which is what wakes
 * `waitFor`, so it would look again only each 50 ms. `vi.waitFor` never watches the page.
 */
export const waitForHook = <T>(check: () => T): Promise<T> => waitFor(check, { interval: 5 });
