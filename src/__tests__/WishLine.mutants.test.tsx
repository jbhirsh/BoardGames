import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import WishLine from '../components/WishLine';
import { FilterProvider } from '../context/FilterContext';
import type { WishlistItem } from '../data/types';
import { WishlistFixture } from './helpers/WishlistFixture';
import { WISHLIST } from './helpers/wishlist';

const bare: WishlistItem = {
  ...WISHLIST[0],
  expands: undefined,
  suggestedBy: undefined,
  kw: [],
  players: '2–4',
  dur: '30 min',
  desc: 'A long and rambling description that says nothing like the pitch at all.',
};

const renderLine = (item: WishlistItem, voteCount = 0) =>
  render(
    <MemoryRouter>
      <FilterProvider>
        <WishlistFixture>
          <ul>
            <WishLine
              item={item}
              voteCount={voteCount}
              voted={false}
              onVote={() => {}}
              isOpen={false}
              onToggle={() => {}}
              headingLevel={3}
            />
          </ul>
        </WishlistFixture>
      </FilterProvider>
    </MemoryRouter>,
  );

describe('WishLine, its pitch column', () => {
  it("is the entry's own short description when it has one", () => {
    renderLine({ ...bare, short: 'The pitch, in one line.' });
    expect(screen.getByText('The pitch, in one line.')).toBeInTheDocument();
  });

  it('is the start of the description when it has none', () => {
    renderLine({ ...bare, short: undefined });
    expect(screen.getByText(/^A long and rambling description/)).toBeInTheDocument();
  });
});

describe('WishLine, its facts column', () => {
  const unfinished: WishlistItem = { ...bare, players: '', dur: '', short: 'The pitch, in one line.' };
  const metaLine = () => document.querySelector('p.line-meta') as HTMLElement;

  it('shows the pitch when there are no players or time, whatever the votes', () => {
    renderLine(unfinished, 3);
    expect(metaLine()).toHaveTextContent('The pitch, in one line.');
  });
});
