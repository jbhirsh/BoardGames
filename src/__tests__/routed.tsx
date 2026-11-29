import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import { CollectionFixture } from './helpers/GamesFixture';

/**
 * Renders `element` at `path` in a memory data router, starting on the last
 * of `entries`, and returns the router. Its `state` then shows where a link
 * went, with what location state, and whether it pushed, replaced or went
 * back (`historyAction`). Anywhere else renders nothing. The games query's
 * answer is already in, with the seed's collection (CollectionFixture).
 */
export function renderRouted(element: ReactElement, entries: InitialEntry[] = ['/'], path = '/') {
  const router = createMemoryRouter(
    [
      { path, element },
      { path: '*', element: null },
    ],
    { initialEntries: entries, initialIndex: entries.length - 1 },
  );
  render(
    <CollectionFixture>
      <RouterProvider router={router} />
    </CollectionFixture>,
  );
  return router;
}
