import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FilterSheet from '../components/FilterBar/FilterSheet';
import { FilterProvider } from '../context/FilterContext';
import { WishlistFixture } from './helpers/WishlistFixture';
import { CollectionFixture } from './helpers/GamesFixture';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sheet = (props: Parameters<typeof FilterSheet>[0] = {}) =>
  render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <FilterSheet {...props} />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );

describe('FilterSheet, exactly', () => {
  it('starts closed unless it is told to open', () => {
    sheet();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('listens for a touch outside a field only while it is open', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const taps = (spy: typeof add) => spy.mock.calls.filter((c) => c[0] === 'pointerdown').length;
    const { unmount } = sheet();
    expect(taps(add)).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    // The sheet's own, and one each for its Sort and Time menus.
    expect(taps(add)).toBe(3);
    expect(taps(remove)).toBe(0);
    unmount();
    expect(taps(remove)).toBe(3);
  });
});
