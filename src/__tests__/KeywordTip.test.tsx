import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { KeywordGroups } from '../components/FilterBar/FilterOptions';
import { FilterProvider } from '../context/FilterContext';
import { KEYWORD_GROUPS, KW, KW_HINT } from '../data/keywords';
import { CollectionFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';

function tiles() {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <KeywordGroups />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('a keyword tile’s tip', () => {
  it('has a one-line meaning for every keyword in a group', () => {
    for (const id of KEYWORD_GROUPS.flatMap((g) => g.keywords)) expect(KW_HINT[id].length).toBeGreaterThan(0);
  });

  it('opens on a tap with the name and meaning, and closes on a tap elsewhere', () => {
    tiles();
    const tile = screen.getByRole('button', { name: KW['deck-building'] });
    fireEvent.click(tile);
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent(KW['deck-building']);
    expect(tip).toHaveTextContent(KW_HINT['deck-building']);
    expect(tile).toHaveAttribute('aria-describedby', tip.id);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('opens on a mouse hover and closes when the mouse leaves', () => {
    tiles();
    const tile = screen.getByRole('button', { name: KW.social });
    fireEvent.pointerEnter(tile, { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip')).toHaveTextContent(KW_HINT.social);
    fireEvent.pointerLeave(tile, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('stays closed when a finger touches without a tap leaving it open', () => {
    tiles();
    fireEvent.pointerEnter(screen.getByRole('button', { name: KW.social }), { pointerType: 'touch' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
