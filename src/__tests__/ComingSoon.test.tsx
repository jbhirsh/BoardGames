import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import ComingSoon from '../components/ComingSoon';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import { COLLECTION, COMING_SOON, SHELF } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { stubMatchMedia } from './helpers/stubMatchMedia';

function renderComingSoon() {
  function WithControls() {
    const { dispatch } = useFilter();
    return (
      <>
        <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'unstoppable' })}>Search</button>
        <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'catan' })}>Miss</button>
        <button onClick={() => dispatch({ type: 'SET_VIEW', payload: 'grid' })}>Cards</button>
        <ComingSoon />
      </>
    );
  }
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <WithControls />
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('the games on their way', () => {
  it('keeps them out of the collection and in their own list', () => {
    expect(COMING_SOON.length).toBeGreaterThan(0);
    expect(COMING_SOON.every((g) => g.arriving)).toBe(true);
    expect(SHELF.some((g) => g.arriving)).toBe(false);
    expect(COLLECTION).toHaveLength(SHELF.length + COMING_SOON.length);
  });
});

describe('ComingSoon', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('lists each game on its way as a table row, tagged with when it is due, as the collection does', () => {
    renderComingSoon();
    expect(screen.getByRole('heading', { level: 2, name: 'Coming Soon' })).toBeInTheDocument();
    expect(document.querySelector('.game-card')).toBeNull();
    for (const game of COMING_SOON) {
      const row = screen.getByText(game.name, { selector: 'span.col-name.col-name' }).closest('tr') as HTMLElement;
      expect(within(row).getByRole('button', { name: `${game.name}: arriving ${game.arriving}` })).toBeInTheDocument();
    }
  });

  it('lists them as cards when the collection is cards', () => {
    renderComingSoon();
    fireEvent.click(screen.getByText('Cards'));
    expect(document.querySelector('table')).toBeNull();
    for (const game of COMING_SOON) {
      const card = screen.getByRole('heading', { level: 3, name: game.name }).closest('.game-card') as HTMLElement;
      const calendar = within(card).getByRole('button', { name: new RegExp(`${game.name}: arriving`) });
      fireEvent.click(calendar);
      // The tip is in a portal, outside the card.
      expect(screen.getByText(`Arriving ${game.arriving}`)).toBeInTheDocument();
      fireEvent.click(calendar);
    }
  });

  it('lists them as a line each on a phone, tagged with when it is due', () => {
    stubMatchMedia(true);
    renderComingSoon();
    expect(document.querySelector('table')).toBeNull();
    for (const game of COMING_SOON) {
      const line = screen.getByRole('heading', { level: 3, name: game.name }).closest('.line') as HTMLElement;
      expect(within(line).getByRole('button', { name: `${game.name}: arriving ${game.arriving}` })).toBeInTheDocument();
    }
  });

  it('opens one line at a time on a phone, leaving the others closed', () => {
    stubMatchMedia(true);
    renderComingSoon();
    // A line's own button, not a button of the same name inside an open pop-up.
    const toggles = () =>
      screen.getAllByRole('button', { name: /^More about / }).filter((b) => b.hasAttribute('aria-haspopup'));
    const expanded = () => toggles().map((b) => b.getAttribute('aria-expanded'));
    const names = toggles().map((b) => b.getAttribute('aria-label')!.replace(/^More about /, ''));
    expect(names).toHaveLength(COMING_SOON.length);
    expect(names.length).toBeGreaterThan(1);
    expect(expanded()).toEqual(names.map(() => 'false'));
    fireEvent.click(screen.getByRole('button', { name: `More about ${names[0]}` }));
    expect(expanded()).toEqual(names.map((_, i) => (i === 0 ? 'true' : 'false')));
    fireEvent.click(screen.getByRole('button', { name: `More about ${names[1]}` }));
    expect(expanded()).toEqual(names.map((_, i) => (i === 1 ? 'true' : 'false')));
  });

  it('opens a row on a click, as the collection does', () => {
    renderComingSoon();
    const first = COMING_SOON[0]!.name;
    const toggle = screen.getByRole('button', { name: `More about ${first}` });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: `More about ${first}` })).toHaveAttribute('aria-expanded', 'true');
  });

  it('follows the search, and goes away when nothing on its way fits', () => {
    renderComingSoon();
    fireEvent.click(screen.getByText('Search'));
    expect(
      screen.getByText('Dungeon Crawler Carl: Unstoppable', { selector: 'span.col-name.col-name' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Arkham Horror: Remastered', { selector: 'span.col-name.col-name' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Miss'));
    expect(screen.queryByRole('heading', { name: 'Coming Soon' })).not.toBeInTheDocument();
  });

  it('hides with the collection while the wishlist is showing', () => {
    const { container } = render(
      <MemoryRouter>
        <CollectionFixture>
          <FilterProvider>
            <ComingSoon hidden />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
    expect(container.querySelector('section.coming-soon')).toHaveAttribute('hidden');
    expect(screen.queryByRole('heading', { name: 'Coming Soon' })).not.toBeInTheDocument();
  });
});
