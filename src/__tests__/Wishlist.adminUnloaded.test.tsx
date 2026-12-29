import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Wishlist from '../components/Wishlist';
import { FilterProvider } from '../context/FilterContext';
import { WishlistProvider } from '../context/WishlistContext';
import { GamesProvider } from '../context/GamesContext';
import { AuthContext } from '../context/authContextValue';
import { FEW_WISHES, answerWith } from './helpers/wishlist';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubGraphql } from './helpers/graphqlFetch';
import { loaded } from './helpers/loaded';

// The owner's panel is a chunk of its own, which can fail to load. A module of its own, as the mock
// holds for every import in the file.
vi.mock('../components/AdminPanel', () => {
  throw new Error('chunk failed to load');
});

describe('a wishlist whose owner panel did not load', () => {
  it('says so where the tools would be', async () => {
    stubMatchMedia(false);
    stubGraphql({
      Games: () => answerWith([], [FEW_WISHES[0].id]),
      PendingSuggestions: () => ({ pendingSuggestions: [] }),
      WishlistVotes: () => ({ wishlistVotes: { counts: [], myVotes: [] } }),
    });
    render(
      <MemoryRouter initialEntries={['/?c=want']}>
        <GamesProvider>
          <FilterProvider>
            <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
              <WishlistProvider>
                <Wishlist hidden={false} />
              </WishlistProvider>
            </AuthContext.Provider>
          </FilterProvider>
        </GamesProvider>
      </MemoryRouter>,
    );
    await loaded(import('../components/AdminPanel'));
    expect(screen.getByText('Couldn’t load your tools. Reload the page to try again.')).toBeInTheDocument();
  });
});
