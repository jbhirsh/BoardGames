import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import WishPopup from '../components/WishPopup';
import { FilterProvider } from '../context/FilterContext';
import type { WishlistItem } from '../data/types';

// A wishlist entry's pop-up: its facts, who suggested it, the base game an expansion
// needs, the vote, and the pages of a family.

const base: WishlistItem = {
  source: 'curated',
  blurb: '',
  id: 'root',
  name: 'Root',
  desc: 'Woodland war.',
  yt: 'root review',
  players: '2–4',
  type: 'strategy',
  min: 2,
  max: 4,
  dur: '60 min',
  mins: 60,
  kw: ['strategy'],
  awards: [],
};

const riverfolk: WishlistItem = { ...base, id: 'root-riverfolk', name: 'Root: The Riverfolk', desc: 'Otters arrive.' };

function renderPopup(over: Partial<React.ComponentProps<typeof WishPopup>> = {}) {
  const onVote = vi.fn();
  const onClose = vi.fn();
  render(
    <MemoryRouter>
      <FilterProvider>
        <WishPopup item={base} voteCount={3} voted={false} onVote={onVote} onClose={onClose} {...over} />
      </FilterProvider>
    </MemoryRouter>,
  );
  return { onVote, onClose };
}

afterEach(cleanup);

describe('WishPopup', () => {
  it('shows the entry, its credit and a vote that votes for the entry', () => {
    const { onVote } = renderPopup({ item: { ...base, suggestedBy: 'Robin' } });
    expect(screen.getByRole('dialog')).toHaveTextContent('Woodland war.');
    expect(screen.getByText('Suggested by Robin')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Vote for/ }));
    expect(onVote).toHaveBeenCalledWith('root');
  });

  it('says which base game an expansion needs', () => {
    renderPopup({ item: { ...base, expands: 'Catan' } });
    expect(screen.getByRole('dialog')).toHaveTextContent('Needs Catan.');
  });

  it('turns through a family, and the vote follows the page', () => {
    const { onVote } = renderPopup({
      family: { pages: [base, riverfolk], counts: { root: 3, 'root-riverfolk': 1 }, myVotes: new Set() },
    });
    fireEvent.click(within(screen.getByRole('group', { name: 'Versions' })).getAllByRole('button')[1]!);
    expect(screen.getByRole('dialog')).toHaveTextContent('Otters arrive.');
    fireEvent.click(screen.getByRole('button', { name: /^Vote for/ }));
    expect(onVote).toHaveBeenCalledWith('root-riverfolk');
  });
});
