import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import { CollectionFixture } from './helpers/GamesFixture';

/**
 * Renders `element` at `path` in a memory router, from the last of
 * `entries`, returning the router. Its `state` shows navigations. Other
 * paths render nothing. The answer is in (CollectionFixture).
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
