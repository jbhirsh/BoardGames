import { describe, it, expect, vi, afterEach } from 'vitest';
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

afterEach(() => vi.restoreAllMocks());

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

  it('closes on Escape without closing what is behind it', () => {
    tiles();
    const tile = screen.getByRole('button', { name: KW.social });
    fireEvent.click(tile);
    const behind = vi.fn();
    document.addEventListener('keydown', behind);
    fireEvent.keyDown(tile, { key: 'Enter' });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.keyDown(tile, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(behind).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(tile, { key: 'Escape' });
    expect(behind).toHaveBeenCalledTimes(2);
    document.removeEventListener('keydown', behind);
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

  it('closes on a tap that lands on another tile, but not on its own', () => {
    tiles();
    const tile = screen.getByRole('button', { name: KW.social });
    fireEvent.click(tile);
    fireEvent.pointerDown(tile);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('button', { name: KW.classic }));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('stops listening for taps once it is closed', () => {
    tiles();
    const remove = vi.spyOn(document, 'removeEventListener');
    const tile = screen.getByRole('button', { name: KW.social });
    fireEvent.click(tile);
    fireEvent.pointerDown(document.body);
    expect(remove).toHaveBeenCalledWith('pointerdown', expect.any(Function));
  });

  it('stays open when a finger lifts off its tile', () => {
    tiles();
    const tile = screen.getByRole('button', { name: KW.social });
    fireEvent.click(tile);
    fireEvent.pointerLeave(tile, { pointerType: 'touch' });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('opens for the keyboard, only when the focus shows, and closes when it leaves', () => {
    tiles();
    const tile = screen.getByRole('button', { name: KW.social });
    const matches = vi.spyOn(tile, 'matches').mockReturnValue(false);
    fireEvent.focus(tile);
    expect(screen.queryByRole('tooltip')).toBeNull();
    matches.mockReturnValue(true);
    fireEvent.focus(tile);
    expect(matches).toHaveBeenCalledWith(':focus-visible');
    expect(screen.getByRole('tooltip')).toHaveTextContent(KW_HINT.social);
    fireEvent.blur(tile);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
