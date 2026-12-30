import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider, useSearchParams } from 'react-router';
import RouteAnnouncer from '../components/RouteAnnouncer';

function Page({ title }: { title: string }) {
  const [, setParams] = useSearchParams();
  return (
    <>
      <title>{title}</title>
      <button onClick={() => setParams({ c: 'want' })}>want</button>
    </>
  );
}

const setup = () => {
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <RouteAnnouncer />
            <Outlet />
          </>
        ),
        children: [
          { path: '/', element: <Page title="The Game Room" /> },
          { path: '/plays', element: <Page title="Plays · The Game Room" /> },
          { path: '/slow', element: <p>loading</p> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
};

const region = () => screen.getByTestId('route-announcer');

describe('RouteAnnouncer', () => {
  afterEach(cleanup);

  it('is a polite region that says nothing on the first page', () => {
    setup();
    expect(region()).toHaveAttribute('aria-live', 'polite');
    expect(region()).toBeEmptyDOMElement();
  });

  it("says the new page's title once it has one, and home's again on the way back", async () => {
    const router = setup();
    await act(() => router.navigate('/plays'));
    await act(async () => {});
    expect(region()).toHaveTextContent('Plays · The Game Room');
    await act(() => router.navigate('/'));
    await act(async () => {});
    expect(region()).toHaveTextContent('The Game Room');
  });

  it("waits for a page still loading, then says its title, never the site's bare name meanwhile", async () => {
    const router = setup();
    await act(() => router.navigate('/slow'));
    expect(region()).toBeEmptyDOMElement();
    const title = document.createElement('title');
    title.textContent = 'Slow page · The Game Room';
    await act(() => Promise.resolve(void document.head.prepend(title)));
    expect(region()).toHaveTextContent('Slow page · The Game Room');
    title.remove();
  });

  it('says nothing for a page with no title at all', async () => {
    const router = setup();
    await act(() => router.navigate('/slow'));
    await act(async () => {});
    expect(region()).toBeEmptyDOMElement();
  });

  it('hears a title whose text is filled in later, and stops listening once the page is left', async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const router = setup();
    await act(() => router.navigate('/slow'));
    const title = document.createElement('title');
    const text = document.createTextNode('');
    title.append(text);
    await act(() => Promise.resolve(void document.head.prepend(title)));
    expect(region()).toBeEmptyDOMElement();
    // The site's bare name stands for a page still loading, anywhere but home.
    await act(() => Promise.resolve(void (text.data = 'The Game Room')));
    expect(region()).toBeEmptyDOMElement();
    await act(() => Promise.resolve(void (text.data = 'Filled in · The Game Room')));
    expect(region()).toHaveTextContent('Filled in · The Game Room');
    disconnect.mockClear();
    await act(() => router.navigate('/plays'));
    expect(disconnect).toHaveBeenCalledOnce();
    title.remove();
    disconnect.mockRestore();
  });

  it('says nothing when only the query changes', async () => {
    setup();
    await act(() => Promise.resolve(screen.getByRole('button', { name: 'want' }).click()));
    expect(region()).toBeEmptyDOMElement();
  });
});
