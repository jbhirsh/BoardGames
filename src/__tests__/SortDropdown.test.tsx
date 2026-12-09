import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SortDropdown from '../components/FilterBar/SortDropdown';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';

function renderPill(url = '/') {
  const onToggle = vi.fn();
  render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <SortDropdown isOpen={false} onToggle={onToggle} />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
  return screen.getByRole('button', { name: /Sort/ });
}

describe('SortDropdown', () => {
  it('is never styled active, whatever the sort', () => {
    expect(renderPill()).not.toHaveClass('active');
  });

  it.each([
    ['', 'A→Z'],
    ['/?s=group', 'By type'],
    ['/?s=quick', 'Quickest'],
    ['/?s=long', 'Longest'],
  ])('says the sort in short on its pill (%s)', (url, label) => {
    const pill = renderPill(url);
    expect(within(pill).getByText(label)).toHaveClass('text-blue');
  });
});
