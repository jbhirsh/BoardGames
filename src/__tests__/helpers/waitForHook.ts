import { waitFor } from '@testing-library/react';

/**
 * `waitFor` for a hook, or a request sent. Neither changes the page, which is what wakes `waitFor`,
 * so it would look again only each 50 ms.
 */
export const waitForHook = <T>(check: () => T): Promise<T> => waitFor(check, { interval: 5 });
