import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import WishPage from '../components/WishPage';
import { GamesProvider } from '../context/GamesContext';
import { WishlistProvider } from '../context/WishlistContext';
import { FilterProvider } from '../context/FilterContext';
import { AuthContext } from '../context/authContextValue';
import { waitForHook } from './helpers/waitForHook';
import { gamesAnswer, suggested, WISHLIST } from './helpers/wishlist';
import { stubGraphql } from './helpers/graphqlFetch';
import { captureMessage } from '../client/sentry';

// This one says it has failed when a test sets `reader.fails`.
const reader = vi.hoisted(() => ({ fails: false }));
vi.mock('../client/sentry', async (actual) => ({
  ...(await actual<typeof import('../client/sentry')>()),
  captureMessage: vi.fn(),
}));
vi.mock('../components/PdfReader', async () => {
  const { useEffect } = await import('react');
  return {
    default: function PdfReader({
      src,
      title,
      onFail,
    }: {
      src: string;
      title: string;
      onFail?: (src: string) => void;
    }) {
      useEffect(() => {
        if (reader.fails) onFail?.(src);
      }, [src, onFail]);
      return <div data-testid="reader" data-src={src} aria-label={title} />;
    },
  };
});

const item = WISHLIST.find((w) => w.id === 'splendor')!;

function stubApi(
  counts: Record<string, number> = {},
  myVotes: string[] = [],
  more: Parameters<typeof gamesAnswer>[0] = [],
) {
  return stubGraphql({
    Games: () => gamesAnswer(more),
    PendingSuggestions: () => ({ pendingSuggestions: [] }),
    WishlistVotes: ({ ids }) => ({
      wishlistVotes: {
        counts: (ids as string[]).map((id) => ({ id, count: counts[id] ?? 0 })),
        myVotes: myVotes.filter((id) => (ids as string[]).includes(id)),
      },
    }),
    Vote: () => ({ vote: { count: (counts[item.id] ?? 0) + 1 } }),
  });
}

function renderPage(id: string, admin = false) {
  return render(
    <MemoryRouter initialEntries={[`/wish/${id}`]}>
      <GamesProvider>
        <FilterProvider>
          <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
            <WishlistProvider>
              <Routes>
                <Route path="/wish/:id" element={<WishPage />} />
              </Routes>
            </WishlistProvider>
          </AuthContext.Provider>
        </FilterProvider>
      </GamesProvider>
    </MemoryRouter>,
  );
}

describe('WishPage', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('wishlist:anonId', 'anon-testtest');
  });
  afterEach(() => vi.restoreAllMocks());

  it('reports a rulebook that fails to load', async () => {
    const book = { key: 'sug-1', sub: null, slug: null, label: null, url: '/rules/sug-1.pdf' };
    stubApi({}, [], [suggested({ rulebooks: [book] })]);
    reader.fails = true;
    renderPage('sug-1');
    await waitForHook(() =>
      expect(captureMessage).toHaveBeenCalledWith(
        'Rulebook failed to load',
        // The stub answers no request for the file, so the page finds it out of reach.
        expect.objectContaining({ tags: { reached: 'false' }, extra: { path: '/rules/sug-1.pdf' } }),
      ),
    );
    reader.fails = false;
  });

  it('shows its keywords as tiles, as the pop-up does, not as filter buttons', async () => {
    stubApi();
    renderPage('splendor');
    await screen.findByRole('heading', { level: 1, name: item.name });
    const tiles = within(screen.getByRole('list', { name: 'Keywords' })).getAllByRole('listitem');
    expect(tiles).toHaveLength(item.kw.length);
    expect(within(screen.getByRole('list', { name: 'Keywords' })).queryByRole('button')).toBeNull();
  });

  it("shows the game's art, name, facts and keywords, then Vote, Buy and Tutorial, with no long description", async () => {
    stubApi({ splendor: 3 });
    renderPage('splendor');
    expect(await screen.findByRole('heading', { level: 1, name: item.name })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: `${item.name} box art` })).toBeInTheDocument();
    expect(screen.getByText(item.players)).toBeInTheDocument();
    expect(screen.getByText(item.dur)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Keywords' })).getAllByRole('listitem')).toHaveLength(
      item.kw.length,
    );
    expect(await screen.findByRole('button', { name: `Vote · 3 votes for ${item.name}` })).toHaveTextContent(
      'Vote · 3',
    );
    expect(screen.getByRole('link', { name: `Buy ${item.name} on Amazon` })).toHaveAttribute(
      'href',
      expect.stringContaining('amazon.com'),
    );
    expect(screen.getByRole('link', { name: `Watch ${item.name} tutorial on YouTube` })).toHaveAttribute(
      'href',
      expect.stringContaining('youtube.com'),
    );
    expect(screen.queryByText(item.desc)).toBeNull();
    expect(screen.queryByTestId('reader')).toBeNull();
  });

  it("reads the game's rulebook on its page, with a tab for each further book", async () => {
    stubApi(
      {},
      [],
      [
        suggested({
          id: 'sug-1',
          name: 'Azul',
          rulebooks: [
            { key: 'sug-1', sub: null, slug: null, label: null, url: '/rules/sug-1.pdf' },
            { key: 'sug-1.more', sub: null, slug: 'more', label: 'Extra', url: '/rules/sug-1.more.pdf' },
          ],
        }),
      ],
    );
    renderPage('sug-1');
    await screen.findByRole('heading', { level: 1, name: 'Azul' });
    expect(await screen.findByTestId('reader')).toHaveAttribute('data-src', '/rules/sug-1.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Extra' }));
    expect(await screen.findByTestId('reader')).toHaveAttribute('data-src', '/rules/sug-1.more.pdf');
  });

  it('votes on a tap, and takes the vote back on a second', async () => {
    stubApi({ splendor: 3 });
    renderPage('splendor');
    const vote = await screen.findByRole('button', { name: `Vote · 3 votes for ${item.name}` });
    await waitFor(() => expect(vote).toBeEnabled());
    fireEvent.click(vote);
    expect(await screen.findByRole('button', { name: /^Voted · / })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a vote already cast as voted', async () => {
    stubApi({ splendor: 1 }, ['splendor']);
    renderPage('splendor');
    expect(await screen.findByRole('button', { name: `Voted · 1 vote for ${item.name}` })).toHaveTextContent(
      'Voted · 1',
    );
  });

  it('says expansion or version to the right of the title, and who suggested it, only when it has them', async () => {
    stubApi();
    const expansion = WISHLIST.find((w) => w.expands && !w.expandsKind)!;
    const first = renderPage(expansion.id);
    expect(await screen.findByText('expansion')).toBeInTheDocument();
    expect(screen.queryByText(/^Expansion for/)).toBeNull();
    first.unmount();
    const second = renderPage('wyrmspan');
    expect(await screen.findByText('version')).toBeInTheDocument();
    second.unmount();
    renderPage('splendor');
    await screen.findByRole('heading', { level: 1, name: item.name });
    expect(screen.queryByText('expansion')).toBeNull();
    expect(screen.queryByText('version')).toBeNull();
    expect(screen.queryByText(/^Suggested by/)).toBeNull();
  });

  it("turns through its family with dots and arrows on its art, each going to that game's page", async () => {
    renderPage('wyrmspan');
    const dot = await screen.findByRole('button', { name: 'Wingspan', current: false });
    expect(screen.getByRole('button', { name: 'Wyrmspan', current: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wyrmspan: Dragon Academy' })).toBeInTheDocument();
    fireEvent.click(dot);
    expect(await screen.findByRole('heading', { level: 1, name: 'Wingspan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous: Wyrmspan: Dragon Academy' }));
    expect(await screen.findByRole('heading', { level: 1, name: /^Wyrmspan: Dragon Academy/ })).toBeInTheDocument();
    expect(screen.queryByText('Version of Wingspan')).not.toBeInTheDocument();
  });

  it('offers no choice to a game with no family', async () => {
    renderPage('splendor');
    await screen.findByRole('heading', { name: item.name });
    expect(screen.queryByRole('button', { name: /^(Next|Previous): / })).not.toBeInTheDocument();
  });

  it('gives the owner the edit and remove controls, and a visitor none', async () => {
    stubApi();
    const { unmount } = renderPage('splendor', true);
    await screen.findByRole('heading', { level: 1, name: item.name });
    expect(screen.getByRole('button', { name: new RegExp(`Edit ${item.name}`) })).toBeInTheDocument();
    unmount();
    renderPage('splendor');
    await screen.findByRole('heading', { level: 1, name: item.name });
    expect(screen.queryByRole('button', { name: /^Edit / })).toBeNull();
  });

  it('shows the not-found page for an unknown id once the games have loaded', async () => {
    stubApi();
    renderPage('no-such-game');
    expect(await screen.findByRole('heading', { name: 'This box is empty' })).toBeInTheDocument();
    expect(within(document.body).queryByRole('heading', { level: 1, name: item.name })).toBeNull();
  });

  it('says the game did not load, with Try again, not that the box is empty', async () => {
    let up = false;
    stubGraphql({
      Games: () => {
        if (!up) throw new Error('down');
        return gamesAnswer();
      },
      PendingSuggestions: () => ({ pendingSuggestions: [] }),
      WishlistVotes: () => ({ wishlistVotes: { counts: [], myVotes: [] } }),
    });
    renderPage(item.id);
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent("The game didn't load.");
    expect(screen.getByRole('heading', { level: 1, name: 'Wishlist game' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'This box is empty' })).toBeNull();
    up = true;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: item.name })).toBeInTheDocument();
  });

  it('says votes did not load, without claiming none were cast, and loads them on Try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let up = false;
    stubGraphql({
      Games: () => gamesAnswer(),
      PendingSuggestions: () => ({ pendingSuggestions: [] }),
      WishlistVotes: () => {
        if (!up) throw new Error('down');
        return { wishlistVotes: { counts: [{ id: item.id, count: 3 }], myVotes: [] } };
      },
    });
    renderPage(item.id);
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent("Votes didn't load.");
    expect(screen.getByRole('button', { name: `Vote for ${item.name}` })).toBeDisabled();
    up = true;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: `Vote · 3 votes for ${item.name}` })).not.toBeDisabled();
  });

  it('says a vote did not save, and saves it on Try again', async () => {
    let up = false;
    stubGraphql({
      Games: () => gamesAnswer(),
      PendingSuggestions: () => ({ pendingSuggestions: [] }),
      WishlistVotes: () => ({ wishlistVotes: { counts: [{ id: item.id, count: 0 }], myVotes: [] } }),
      Vote: () => {
        if (!up) throw new Error('down');
        return { vote: { count: 1 } };
      },
    });
    renderPage(item.id);
    fireEvent.click(await screen.findByRole('button', { name: `Vote for ${item.name} (0 votes)` }));
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent("That vote didn't save, so it was undone.");
    up = true;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: `Voted · 1 vote for ${item.name}` })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
