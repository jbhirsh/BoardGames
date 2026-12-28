import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import WishPage from '../components/WishPage';
import { GamesProvider } from '../context/GamesContext';
import { WishlistProvider } from '../context/WishlistContext';
import { FilterProvider } from '../context/FilterContext';
import { AuthContext } from '../context/authContextValue';
import { gamesAnswer, suggested, WISHLIST } from './helpers/wishlist';
import { stubGraphql } from './helpers/graphqlFetch';
import { loaded } from './helpers/loaded';
// Loaded with the file, as the pencil's tests are not about its load.
import '../components/EditGameSheet';

vi.mock('../components/PdfReader', () => ({
  default: ({ src, title }: { src: string; title: string }) => (
    <div data-testid="reader" data-src={src} aria-label={title} />
  ),
}));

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

const books = [
  { key: 'sug-1', sub: null, slug: null, label: null, url: '/rules/sug-1.pdf' },
  { key: 'sug-1.more', sub: null, slug: 'more', label: 'Extra', url: '/rules/sug-1.more.pdf' },
];

describe('WishPage, exactly', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('wishlist:anonId', 'anon-testtest');
  });
  afterEach(() => vi.restoreAllMocks());

  it('names its first rulebook Rules and lights the tab shown', async () => {
    stubApi({}, [], [suggested({ id: 'sug-1', name: 'Azul', rulebooks: books })]);
    renderPage('sug-1');
    await screen.findByRole('heading', { level: 1, name: 'Azul' });
    const rules = screen.getByRole('button', { name: 'Rules' });
    const extra = screen.getByRole('button', { name: 'Extra' });
    expect(rules).toHaveAttribute('aria-pressed', 'true');
    expect(extra).toHaveAttribute('aria-pressed', 'false');
    expect(rules).toHaveClass('bg-blue-fill');
    expect(extra).not.toHaveClass('bg-blue-fill');
    fireEvent.click(extra);
    expect(extra).toHaveAttribute('aria-pressed', 'true');
    expect(extra).toHaveClass('bg-blue-fill');
    expect(rules).toHaveAttribute('aria-pressed', 'false');
    expect(rules).not.toHaveClass('bg-blue-fill');
  });

  it('offers no tabs for a single rulebook', async () => {
    stubApi({}, [], [suggested({ id: 'sug-1', name: 'Azul', rulebooks: [books[0]!] })]);
    renderPage('sug-1');
    await screen.findByRole('heading', { level: 1, name: 'Azul' });
    expect(await screen.findByTestId('reader')).toHaveAttribute('data-src', '/rules/sug-1.pdf');
    expect(screen.queryByRole('button', { name: 'Rules' })).toBeNull();
  });

  it('says Vote with no count until someone has', async () => {
    stubApi();
    renderPage('splendor');
    expect(await screen.findByRole('button', { name: `Vote for ${item.name} (0 votes)` })).toHaveTextContent(/^Vote$/);
  });

  it('shows who suggested it', async () => {
    stubApi({}, [], [suggested({ id: 'sug-1', name: 'Azul', suggestedBy: 'Sam' })]);
    renderPage('sug-1');
    expect(await screen.findByText('Suggested by Sam')).toBeInTheDocument();
  });

  it('keeps a grey box and the owner’s pencil where there is no art, and the pencil opens the edit sheet', async () => {
    stubApi({}, [], [suggested({ id: 'sug-1', name: 'Azul' })]);
    renderPage('sug-1', true);
    await screen.findByRole('heading', { level: 1, name: 'Azul' });
    expect(document.querySelector('.rules-box-art')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Edit Azul/ }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
