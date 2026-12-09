import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import App, { HomePage } from '../App';
import { SHELF } from './helpers/collection';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { operations } from './helpers/graphqlFetch';
import { stubResizeObserver } from './helpers/stubResizeObserver';
import type { BeforeSendEvent } from '@vercel/analytics';

// Vercel Analytics is only a component that reports page views; the test
// takes the props App gives it, to hold what App filters out of them.
const analytics = vi.hoisted(() => ({
  beforeSend: undefined as undefined | ((e: BeforeSendEvent) => BeforeSendEvent | null),
}));
vi.mock('@vercel/analytics/react', () => ({
  Analytics: (props: { beforeSend?: (e: BeforeSendEvent) => BeforeSendEvent | null }) => {
    analytics.beforeSend = props.beforeSend;
    return null;
  },
}));

function renderApp(url = '/') {
  const router = createMemoryRouter(
    [
      {
        element: <App />,
        children: [{ path: '/', element: <HomePage /> }],
      },
    ],
    { initialEntries: [url] },
  );
  return render(<RouterProvider router={router} />);
}

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never lets an emailed link's token reach page-view analytics, and keeps the rest of the event", () => {
    renderApp();
    const sent = analytics.beforeSend!({
      type: 'pageview',
      url: 'https://games.example/approve/sug-aaaaaa?token=secret&x=1',
    });
    expect(sent).toEqual({ type: 'pageview', url: 'https://games.example/approve/sug-aaaaaa?x=1' });
  });

  it("publishes the sticky header's height for the table head to park under", () => {
    const observer = stubResizeObserver();
    try {
      document.documentElement.style.removeProperty('--thead-top');
      renderApp();
      observer.resize(0);
      expect(document.documentElement.style.getPropertyValue('--thead-top')).toBe('0px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('renders without crashing', () => {
    renderApp();
    expect(screen.getByText(/Our Collection/)).toBeInTheDocument();
  });

  it('shows the correct total game count in hero', async () => {
    renderApp();
    const count = SHELF.length.toString();
    // The count reads inside the hero sentence rather than as a standalone
    // figure in the deleted stat strip, once the games query brings it.
    const elements = await screen.findAllByText(new RegExp(`\\b${count}\\b`));
    expect(elements.length).toBeGreaterThanOrEqual(1);
  });

  it('renders all game names in the list', async () => {
    renderApp();
    await screen.findByText(SHELF[0].name);
    for (const game of SHELF) {
      expect(screen.getByText(game.name)).toBeInTheDocument();
    }
  });

  it('shows only the owned games by default, and the wishlist in want mode', async () => {
    renderApp();
    expect(await screen.findByText('Codenames')).toBeVisible();
    // The wishlist stays mounted but hidden, so its rows exist without showing.
    expect(await screen.findByText('Lost Cities')).not.toBeVisible();
    expect(document.querySelectorAll('#collection')).toHaveLength(1);
    expect(document.getElementById('collection')).toHaveTextContent('Our Collection');
    cleanup();

    renderApp('/?c=want');
    expect(await screen.findByText('Lost Cities')).toBeVisible();
    expect(screen.getByText('Splendor')).toBeVisible();
    expect(screen.getByText(/Our Collection/)).not.toBeVisible();
    expect(document.querySelectorAll('#collection')).toHaveLength(1);
    expect(document.getElementById('collection')).toHaveClass('wishlist');
  });

  it('the toggle switches between the two lists without refetching either', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderApp();
    // Both sections have loaded (the wishlist body mounts after suggestions).
    expect(await screen.findByText('Lost Cities')).not.toBeVisible();
    // The votes request is fired by an effect in that same commit, so the row
    // can be in the DOM a tick before it goes out; wait for it, or the
    // baseline races it and the toggle looks like it refetched.
    await waitFor(() => expect(operations(fetchSpy).some((op) => op.operationName === 'WishlistVotes')).toBe(true));
    const requestsAfterLoad = fetchSpy.mock.calls.length;

    // Role queries over the whole page get slower with every game and wishlist
    // entry; look in the visible Own/Want group rather than every button.
    const toggle = () => within(screen.getByRole('group', { name: 'Which games to show' }));
    fireEvent.click(toggle().getByRole('button', { name: 'We want' }));
    expect(screen.getByText('Lost Cities')).toBeVisible();
    expect(screen.getByText(/Our Collection/)).not.toBeVisible();
    fireEvent.click(toggle().getByRole('button', { name: 'We own' }));
    expect(screen.getByText(/Our Collection/)).toBeVisible();
    expect(screen.getByText('Lost Cities')).not.toBeVisible();

    expect(fetchSpy.mock.calls.length).toBe(requestsAfterLoad);
  });

  it("the hero's subtitle follows the Own/Want toggle", () => {
    renderApp('/?c=want');
    const want = 'Help us pick our next game from the wishlist below.';
    expect(screen.getByText(want)).toBeVisible();
    expect(screen.queryByText(/What fits tonight\?/)).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Which games to show' })).getByRole('button', { name: 'We own' }),
    );
    expect(screen.getByText(/What fits tonight\?/)).toBeVisible();
    expect(screen.queryByText(want)).not.toBeInTheDocument();
  });

  it('toggling keeps the scroll position and hands focus to the twin control', async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    renderApp();
    await screen.findByText('Lost Cities');
    scrollTo.mockClear();

    const wantInCollectionHeader = screen.getByRole('button', { name: 'We want' });
    wantInCollectionHeader.focus();
    fireEvent.click(wantInCollectionHeader);

    // The clicked control is now inside a hidden section; its twin in the
    // wishlist header (the only visible "We want") takes focus.
    await waitFor(() => expect(screen.getByRole('button', { name: 'We want' })).toHaveFocus());
    expect(screen.getByRole('button', { name: 'We want' })).not.toBe(wantInCollectionHeader);
    // The URL update that mirrors the mode is not a page change:
    // ScrollRestoration must not reset the window to the top.
    expect(scrollTo).not.toHaveBeenCalled();
    // It renders the whole app, collection and wishlist both, which under
    // coverage instrumentation on a slow machine runs past the 5s default.
  }, 15_000);
});

describe('App on a phone', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lets the active tags scroll away rather than holding a sticky row', () => {
    stubMatchMedia(true);
    const { container } = renderApp('/?p=4');
    const tags = container.querySelector('.atags')!;
    expect(tags).toHaveClass('show');
    expect(container.querySelector('.sticky-header')).not.toContainElement(tags as HTMLElement);
    expect(container.querySelector('.sticky-header .filterbar')).not.toBeNull();
  });

  it('keeps them in the sticky header on a wider screen', () => {
    const { container } = renderApp('/?p=4');
    expect(container.querySelector('.sticky-header .atags')).not.toBeNull();
  });

  it("puts Own/Want and the list's action in a bar at the end of the page", async () => {
    stubMatchMedia(true);
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const { container } = renderApp();
      const bar = screen.getByRole('navigation', { name: 'Which games to show' });
      expect(container.querySelector('.clip-wrap')!.lastElementChild).toBe(bar);
      const own = within(bar).getByRole('button', { name: 'We own' });
      const want = within(bar).getByRole('button', { name: 'We want' });
      expect(own).toHaveAttribute('aria-pressed', 'true');
      expect(within(bar).getByRole('button', { name: 'Pick for us' })).toBeVisible();
      expect(within(bar).queryByRole('button', { name: 'Suggest a game' })).not.toBeInTheDocument();

      fireEvent.click(want);
      expect(want).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(/Our Collection/)).not.toBeVisible();
      expect(within(bar).queryByRole('button', { name: 'Pick for us' })).not.toBeInTheDocument();
      // The form it goes to comes with the wishlist's entries.
      const suggest = within(bar).getByRole('button', { name: 'Suggest a game' });
      await waitFor(() => expect(suggest).toBeEnabled());
      fireEvent.click(suggest);
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('form', { name: 'Suggest a game' }));
      expect(screen.getByLabelText('Game')).toHaveFocus();

      fireEvent.click(own);
      expect(screen.getByText(/Our Collection/)).toBeVisible();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  }, 15_000);

  it('has no bar on a wider screen', () => {
    renderApp();
    expect(screen.queryByRole('navigation', { name: 'Which games to show' })).not.toBeInTheDocument();
  });
});
