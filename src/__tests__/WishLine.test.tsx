import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../context/authContextValue';
import WishLine from '../components/WishLine';
import { FilterProvider } from '../context/FilterContext';
import type { WishlistItem } from '../data/types';
import { WishlistFixture } from './helpers/WishlistFixture';
import { WISHLIST } from './helpers/wishlist';
import { loaded } from './helpers/loaded';
// Loaded with the file, as the pencil's tests are not about its load.
import '../components/EditGameSheet';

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
    expect(screen.getByText('Expansion')).toBeInTheDocument();
    expect(screen.getByText(/Needs Catan/)).toBeInTheDocument();
    expect(screen.queryByText(/^Suggested by/)).toBeNull();
  });

  it('credits the friend who suggested it', () => {
    renderLine({ ...bare, suggestedBy: 'Sam' });
    expect(screen.getByText('Suggested by Sam')).toBeInTheDocument();
    expect(screen.queryByText(/^Expansion for/)).toBeNull();
  });
});

describe('WishLine, closed', () => {
  const closed = (item: WishlistItem, onVote = () => {}) =>
    render(
      <MemoryRouter>
        <FilterProvider>
          <WishlistFixture>
            <ul>
              <WishLine
                item={item}
                voteCount={2}
                voted={false}
                onVote={onVote}
                isOpen={false}
                onToggle={() => {}}
                headingLevel={3}
              />
            </ul>
          </WishlistFixture>
        </FilterProvider>
      </MemoryRouter>,
    );

  it("shows the keyword pills on one line under the facts, as the collection's line does", () => {
    const { container } = closed({ ...bare, kw: ['strategy', 'card-game'] });
    expect(container.querySelectorAll('.kw-pill').length).toBeGreaterThan(0);
  });

  it('draws no pill line for an entry with no keywords', () => {
    const { container } = closed(bare);
    expect(container.querySelector('.kw-pill')).toBeNull();
    expect(container.querySelector('.card-kw')).toBeNull();
  });

  it('puts a small vote heart at the right, with the count, that votes without opening the line', () => {
    const onVote = vi.fn();
    closed(bare, onVote);
    const heart = screen.getByRole('button', { name: `Vote for ${bare.name} (2 votes)` });
    expect(heart).toHaveTextContent('2');
    fireEvent.click(heart);
    expect(onVote).toHaveBeenCalledWith(bare.id);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("puts the small arrow to the game's own page under the heart, without opening the line", () => {
    closed(bare, vi.fn());
    const arrow = screen.getByRole('link', { name: `Open page for ${bare.name}` });
    expect(arrow).toHaveAttribute('href', `/wish/${bare.id}`);
    fireEvent.click(arrow);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('WishLine, for the owner', () => {
  it("opens the edit sheet from the line's pencil", async () => {
    render(
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: async () => {} }}>
        <MemoryRouter>
          <FilterProvider>
            <WishlistFixture>
              <ul>
                <WishLine
                  item={bare}
                  voteCount={0}
                  voted={false}
                  onVote={() => {}}
                  isOpen={false}
                  onToggle={() => {}}
                  headingLevel={3}
                />
              </ul>
            </WishlistFixture>
          </FilterProvider>
        </MemoryRouter>
      </AuthContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: `Edit ${bare.name}` }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
