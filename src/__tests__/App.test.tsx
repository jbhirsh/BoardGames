import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act, isInaccessible } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import App, { HomePage } from '../App';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { shares } from './helpers/shares';
import { textCounts } from './helpers/textCounts';
import { operations, graphqlFetch } from './helpers/graphqlFetch';
import { FEW_GAMES, answerWith, threeGamesAnswer } from './helpers/wishlist';
import { buttonIn } from './helpers/buttons';
import { waitForHook } from './helpers/waitForHook';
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

/** The app at `url`, whose games query answers with three games, or `games`. */
function renderApp(url = '/', games: () => unknown = threeGamesAnswer) {
  vi.stubGlobal('fetch', graphqlFetch({ Games: games }));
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

/** The Own/Want buttons on show, of the two sets. By label: a role query reads the whole page. */
const ownWant = (name: string) => {
  const shown = screen.getAllByLabelText('Which games to show').filter((group) => !isInaccessible(group));
  expect(shown).toHaveLength(1);
  return buttonIn(shown[0]!, name);
};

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
    const observer = stubResizeObserver();
    try {
      document.documentElement.style.removeProperty('--thead-top');
      // The header's height is its own, so the games needn't answer.
      renderApp('/', () => new Promise(() => {}));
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

  it('shows how many games there are, once the query answers', async () => {
    renderApp('/', () => answerWith(['azul', 'catan']));
    expect(await screen.findByText('2 games')).toBeInTheDocument();
  });

  it.each(shares(FEW_GAMES, 2))('renders all game names in the list (part %i)', async (_, games) => {
    renderApp('/', () => answerWith(games.map((g) => g.slug)));
    await screen.findByText(games[0]!.name);
    const shown = textCounts();
    expect(games.filter((game) => shown.get(game.name) !== 1)).toEqual([]);
  });

  it('shows only the owned games by default, and the wishlist in want mode', async () => {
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

  it.each([
    ['Wishlist', '/'],
    ['Collection', '/?c=want'],
  ] as const)('the toggle switches to %s without refetching either list', async (to, from) => {
    renderApp(from, () => answerWith(['azul'], ['lost-cities']));
    const fetchSpy = vi.mocked(globalThis.fetch);
    const shows = (list: 'Collection' | 'Wishlist') => {
      const [shown, hidden] = [screen.getByText(/Our Collection/), screen.getByText('Lost Cities')];
      expect(list === 'Collection' ? shown : hidden).toBeVisible();
      expect(list === 'Collection' ? hidden : shown).not.toBeVisible();
    };
    // Both sections have loaded (the wishlist body mounts after suggestions).
    await screen.findByText('Lost Cities');
    shows(to === 'Wishlist' ? 'Collection' : 'Wishlist');
    // An effect sends the votes request after the row is in the DOM. Wait, or
    // the baseline races it, looking like a toggle refetch.
    await waitForHook(() => expect(operations(fetchSpy).some((op) => op.operationName === 'WishlistVotes')).toBe(true));
    const requestsAfterLoad = fetchSpy.mock.calls.length;

    fireEvent.click(ownWant(to));
    shows(to);
    expect(fetchSpy.mock.calls.length).toBe(requestsAfterLoad);
  });

  it('toggling keeps the scroll position and hands focus to the twin control', async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    renderApp('/', () => answerWith(['azul'], ['lost-cities']));
    await screen.findByText('Lost Cities');
    scrollTo.mockClear();

    const wishlist = () => ownWant('Wishlist');
    const wantInCollectionHeader = wishlist();
    wantInCollectionHeader.focus();
    fireEvent.click(wantInCollectionHeader);

    // The clicked control is now hidden; its wishlist-header twin takes
    // focus.
    await waitForHook(() => expect(wishlist()).toHaveFocus());
    expect(wishlist()).not.toBe(wantInCollectionHeader);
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
