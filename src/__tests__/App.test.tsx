import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import App, { HomePage } from '../App';
import { SHELF } from './helpers/collection';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { textCounts } from './helpers/textCounts';
import { operations, graphqlFetch } from './helpers/graphqlFetch';
import { fewGamesAnswer } from './helpers/wishlist';
import { stubResizeObserver } from './helpers/stubResizeObserver';
import type { BeforeSendEvent } from '@vercel/analytics';

// Vercel Analytics only reports page views; the test takes App's props
// to check its filtering.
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
    vi.unstubAllGlobals();
  });

  it("never lets an emailed link's token reach page-view analytics, and keeps the rest of the event", () => {
    renderApp();
    const sent = analytics.beforeSend!({
      type: 'pageview',
      url: 'https://games.example/approve/sug-aaaaaa?token=secret&x=1',
    });
    expect(sent).toEqual({ type: 'pageview', url: 'https://games.example/approve/sug-aaaaaa?x=1' });
  });

  it("publishes the sticky header's height for the table head to park under", async () => {
    vi.stubGlobal('fetch', graphqlFetch({ Games: fewGamesAnswer }));
    const observer = stubResizeObserver();
    try {
      document.documentElement.style.removeProperty('--thead-top');
      renderApp();
      observer.resize(0);
      await act(() => new Promise((done) => requestAnimationFrame(done)));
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
    // The count reads inside the hero sentence, not a standalone stat,
    // once the query answers.
    const elements = await screen.findAllByText(new RegExp(`\\b${count}\\b`));
    expect(elements.length).toBeGreaterThanOrEqual(1);
  });

  it('renders all game names in the list', async () => {
    renderApp();
    await screen.findByText(SHELF[0].name);
    const shown = textCounts();
    expect(SHELF.filter((game) => shown.get(game.name) !== 1)).toEqual([]);
  });

  it('shows only the owned games by default, and the wishlist in want mode', async () => {
    vi.stubGlobal('fetch', graphqlFetch({ Games: fewGamesAnswer }));
    renderApp();
    expect(await screen.findByText('Azul')).toBeVisible();
    // The wishlist stays mounted but hidden, so its rows exist without showing.
    expect(await screen.findByText('Lost Cities')).not.toBeVisible();
    expect(document.querySelectorAll('#collection')).toHaveLength(1);
    expect(document.getElementById('collection')).toHaveTextContent('Our Collection');
  });

  it('shows the wishlist alone in want mode', async () => {
    renderApp('/?c=want');
    expect(await screen.findByText('Lost Cities')).toBeVisible();
    expect(screen.getByText('Splendor')).toBeVisible();
    expect(screen.getByText(/Our Collection/)).not.toBeVisible();
    expect(document.querySelectorAll('#collection')).toHaveLength(1);
    expect(document.getElementById('collection')).toHaveClass('wishlist');
  });

  it('the toggle switches between the two lists without refetching either', async () => {
    vi.stubGlobal('fetch', graphqlFetch({ Games: fewGamesAnswer }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderApp();
    // Both sections have loaded (the wishlist body mounts after suggestions).
    expect(await screen.findByText('Lost Cities')).not.toBeVisible();
    // An effect sends the votes request after the row is in the DOM. Wait, or
    // the baseline races it, looking like a toggle refetch.
    await waitFor(() => expect(operations(fetchSpy).some((op) => op.operationName === 'WishlistVotes')).toBe(true));
    const requestsAfterLoad = fetchSpy.mock.calls.length;

    // Page-wide role queries slow as entries grow; look only in the visible
    // Own/Want group.
    const toggle = () => within(screen.getByRole('group', { name: 'Which games to show' }));
    fireEvent.click(toggle().getByRole('button', { name: 'Wishlist' }));
    expect(screen.getByText('Lost Cities')).toBeVisible();
    expect(screen.getByText(/Our Collection/)).not.toBeVisible();
    fireEvent.click(toggle().getByRole('button', { name: 'Collection' }));
    expect(screen.getByText(/Our Collection/)).toBeVisible();
    expect(screen.getByText('Lost Cities')).not.toBeVisible();

    expect(fetchSpy.mock.calls.length).toBe(requestsAfterLoad);
  });

  it('toggling keeps the scroll position and hands focus to the twin control', async () => {
    vi.stubGlobal('fetch', graphqlFetch({ Games: fewGamesAnswer }));
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    renderApp();
    await screen.findByText('Lost Cities');
    scrollTo.mockClear();

    const wantInCollectionHeader = screen.getByRole('button', { name: 'Wishlist' });
    wantInCollectionHeader.focus();
    fireEvent.click(wantInCollectionHeader);

    // The clicked control is now hidden; its wishlist-header twin takes
    // focus.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Wishlist' })).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Wishlist' })).not.toBe(wantInCollectionHeader);
    // The URL mirroring the mode isn't a page change: ScrollRestoration
    // mustn't scroll to top.
    expect(scrollTo).not.toHaveBeenCalled();
    // Renders the whole app, which under coverage on slow machines exceeds
    // 5s.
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
      const own = within(bar).getByRole('button', { name: 'Collection' });
      const want = within(bar).getByRole('button', { name: 'Wishlist' });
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
