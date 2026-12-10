import { describe, it, expect, vi, afterEach, onTestFinished } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PhoneNav from '../components/PhoneNav';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import { WishlistContext } from '../context/wishlistContextValue';
import { CollectionFixture } from './helpers/GamesFixture';

function Probe() {
  const { state } = useFilter();
  return <output aria-label="collection">{state.collection}</output>;
}

function renderNav(loaded = true) {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <WishlistContext.Provider value={{ items: [], loaded, failed: false, reload: () => {} }}>
          <FilterProvider>
            <form id="suggest">
              <input aria-label="Game" data-focus-target="field" />
            </form>
            <PhoneNav />
            <Probe />
          </FilterProvider>
        </WishlistContext.Provider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

const own = () => screen.getByRole('button', { name: 'Collection' });
const want = () => screen.getByRole('button', { name: 'Wishlist' });
// A hidden button has no accessible name, so the two are found by their text.
const pick = () => screen.getByText('Pick for us').closest('button')!;
const suggest = () => screen.getByText('Suggest a game').closest('button')!;

describe('PhoneNav', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names itself, and puts Collection, the list’s action and Wishlist in a row', () => {
    renderNav();
    const bar = screen.getByRole('navigation', { name: 'Which games to show' });
    expect(bar).toHaveAttribute('data-phone-nav');
    expect(Array.from(bar.querySelectorAll('button')).map((b) => b.textContent?.trim())).toEqual([
      'Collection',
      'Pick for us',
      'Suggest a game',
      'Wishlist',
    ]);
  });

  it('presses the tab for the list on show, and switches lists when the other is pressed', () => {
    renderNav();
    expect(screen.getByLabelText('collection')).toHaveTextContent('own');
    expect(own()).toHaveAttribute('aria-pressed', 'true');
    expect(want()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(want());
    expect(screen.getByLabelText('collection')).toHaveTextContent('want');
    expect(own()).toHaveAttribute('aria-pressed', 'false');
    expect(want()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(own());
    expect(screen.getByLabelText('collection')).toHaveTextContent('own');
    expect(own()).toHaveAttribute('aria-pressed', 'true');
    expect(want()).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows Pick for us under the collection and Suggest a game under the wishlist, one at a time', () => {
    renderNav();
    expect(pick()).not.toHaveAttribute('hidden');
    expect(suggest()).toHaveAttribute('hidden');
    fireEvent.click(want());
    expect(pick()).toHaveAttribute('hidden');
    expect(suggest()).not.toHaveAttribute('hidden');
    fireEvent.click(own());
    expect(pick()).not.toHaveAttribute('hidden');
    expect(suggest()).toHaveAttribute('hidden');
  });

  it('holds Suggest a game back until the wishlist is in, then takes the reader to the form', () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    onTestFinished(() => {
      Element.prototype.scrollIntoView = original;
    });
    const view = renderNav(false);
    fireEvent.click(want());
    expect(suggest()).toBeDisabled();
    view.unmount();

    renderNav(true);
    fireEvent.click(want());
    expect(suggest()).toBeEnabled();
    fireEvent.click(suggest());
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Game')).toHaveFocus();
  });
});
