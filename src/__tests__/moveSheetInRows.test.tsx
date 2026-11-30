import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameLine from '../components/GameLine';
import GameRow from '../components/GameRow';
import WishLine from '../components/WishLine';
import WishlistRow from '../components/WishlistRow';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { collectionGame } from '../data/collection';
import type { WishlistItem } from '../data/types';
import { ANSWERED } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';

// The sheets are portaled out of the row or line that opens them, and React
// events from a portal bubble to React ancestors: tapping inside one must
// never reach the row's own tap (which would collapse it) or close the sheet.

const item: WishlistItem = {
  id: 'root',
  name: 'Root',
  desc: 'Woodland war.',
  blurb: 'Woodland war.',
  yt: '',
  players: '2–4',
  min: 2,
  max: 4,
  dur: '90 min',
  mins: 90,
  kw: [],
  type: 'suggested',
  awards: [],
  source: 'owner',
};

const moved = collectionGame({
  ...ANSWERED[0],
  id: 'sprawl',
  name: 'Sprawl',
  status: 'ARRIVING',
  arriving: 'Soon',
  group: 'coop',
  detail: [],
  rulebooks: [],
  subgames: [],
});

function renderAsOwner(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
        <CollectionFixture>
          <FilterProvider>{ui}</FilterProvider>
        </CollectionFixture>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

/** Opens the sheet from `opener`, taps inside it, and checks the row never saw a tap. */
function tapInside(opener: string, dialog: string, onToggle: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('button', { name: opener }));
  const sheet = screen.getByRole('dialog', { name: dialog });
  fireEvent.click(screen.getByRole('radio', { name: 'Cooperative' }));
  fireEvent.click(screen.getByLabelText('When is it due? (optional)', { selector: 'input' }));
  fireEvent.click(sheet);
  expect(screen.getByRole('radio', { name: 'Cooperative' })).toBeChecked();
  expect(screen.getByRole('dialog', { name: dialog })).toBe(sheet);
  expect(onToggle).not.toHaveBeenCalled();
}

describe('a sheet opened from a list row or line', () => {
  it('We bought it, from an open wishlist row, takes taps without collapsing the row', () => {
    const onToggle = vi.fn();
    renderAsOwner(
      <table>
        <tbody>
          <WishlistRow item={item} voteCount={0} voted={false} onVote={() => {}} isOpen onToggle={onToggle} />
        </tbody>
      </table>,
    );
    tapInside('We bought Root', 'We bought it: Root', onToggle);
  });

  it('We bought it, from an open wishlist line, takes taps without collapsing the line', () => {
    const onToggle = vi.fn();
    renderAsOwner(
      <ul>
        <WishLine
          item={item}
          voteCount={0}
          voted={false}
          onVote={() => {}}
          isOpen
          onToggle={onToggle}
          headingLevel={4}
        />
      </ul>,
    );
    tapInside('We bought Root', 'We bought it: Root', onToggle);
  });

  it('Edit, from an open collection row, takes taps without collapsing the row', () => {
    const onToggle = vi.fn();
    renderAsOwner(
      <table>
        <tbody>
          <GameRow game={moved} isOpen onToggle={onToggle} />
        </tbody>
      </table>,
    );
    tapInside('Edit Sprawl', 'Change details: Sprawl', onToggle);
  });

  it('Edit, from an open collection line, takes taps without collapsing the line', () => {
    const onToggle = vi.fn();
    renderAsOwner(
      <ul>
        <GameLine game={moved} isOpen onToggle={onToggle} />
      </ul>,
    );
    tapInside('Edit Sprawl', 'Change details: Sprawl', onToggle);
  });
});
