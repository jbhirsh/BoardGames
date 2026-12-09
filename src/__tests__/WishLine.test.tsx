import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import WishLine from '../components/WishLine';
import { FilterProvider } from '../context/FilterContext';
import type { WishlistItem } from '../data/types';
import { WishlistFixture } from './helpers/WishlistFixture';
import { WISHLIST } from './helpers/wishlist';

const bare: WishlistItem = { ...WISHLIST[0], expands: undefined, suggestedBy: undefined, kw: [] };

const renderLine = (item: WishlistItem) =>
  render(
    <MemoryRouter>
      <FilterProvider>
        <WishlistFixture>
          <ul>
            <WishLine
              item={item}
              voteCount={0}
              voted={false}
              onVote={() => {}}
              isOpen
              onToggle={() => {}}
              headingLevel={3}
            />
          </ul>
        </WishlistFixture>
      </FilterProvider>
    </MemoryRouter>,
  );

describe('WishLine, opened', () => {
  it('says nothing of a base game or a suggester when it has neither', () => {
    renderLine(bare);
    expect(screen.queryByText(/^Expansion for/)).toBeNull();
    expect(screen.queryByText(/^Suggested by/)).toBeNull();
    expect(screen.getByText(bare.desc)).toBeInTheDocument();
  });

  it('names the base game of an expansion', () => {
    renderLine({ ...bare, expands: 'Catan' });
    expect(screen.getByText(/^Expansion for Catan/)).toBeInTheDocument();
    expect(screen.queryByText(/^Suggested by/)).toBeNull();
  });

  it('credits the friend who suggested it', () => {
    renderLine({ ...bare, suggestedBy: 'Sam' });
    expect(screen.getByText('Suggested by Sam')).toBeInTheDocument();
    expect(screen.queryByText(/^Expansion for/)).toBeNull();
  });
});
