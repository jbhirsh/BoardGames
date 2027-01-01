import { WishlistFixture } from './helpers/WishlistFixture';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import { SHELF } from './helpers/collection';
import { WISHLIST } from './helpers/wishlist';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { buttonIn, press, buttonsIn } from './helpers/buttons';
import { CollectionFixture } from './helpers/GamesFixture';

function Probe() {
  const { state } = useFilter();
  return (
    <output>{`${state.duration}|${state.players}|${[...state.keywords].join(',')}|${state.baseSort}|${state.keywordMode}|${state.search}`}</output>
  );
}

function renderBar(url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <CollectionFixture>
        <FilterProvider>
          <WishlistFixture>
            <FilterBar />
            <section id="collection" />
            <Probe />
          </WishlistFixture>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

const filtersButton = () => buttonIn(document, /^Filters/);
const sheet = () => screen.getByLabelText('Filters', { selector: '[role="dialog"]' });

describe('the filter bar on a phone', () => {
  beforeEach(() => {
    stubMatchMedia(true);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is the search and one Filters button, with no pills', () => {
    renderBar();
    expect(screen.getByPlaceholderText('Search games...')).toBeInTheDocument();
    expect(filtersButton()).toHaveTextContent(/^Filters$/);
    expect(filtersButton()).not.toHaveClass('active');
    expect(filtersButton()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('button', { name: /^Time/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('counts the filters in play, but not the search, which has its own box', () => {
    renderBar('/?d=15&p=4&k=party,word&q=cat');
    expect(filtersButton()).toHaveTextContent('Filters · 4');
    // The dot is for the eye only.
    expect(filtersButton()).toHaveAccessibleName('Filters 4');
    expect(filtersButton()).toHaveClass('active');
  });

  it('opens a sheet with every choice', () => {
    renderBar();
    fireEvent.click(filtersButton());
    expect(sheet()).toHaveAttribute('aria-modal', 'true');
    expect(sheet()).toHaveFocus();
    expect(
      within(sheet())
        .getAllByRole('heading')
        .map((h) => h.textContent),
    ).toEqual(['Filters', 'Keywords']);
    // Sort and length are two pills, the player count a box, the keywords three open groups.
    expect(buttonIn(sheet(), /^Sort/)).toBeInTheDocument();
    expect(buttonIn(sheet(), /^Time/)).toBeInTheDocument();
    expect(within(sheet()).getAllByRole('button', { expanded: true })).toHaveLength(3);
    expect(buttonIn(sheet(), `Show ${SHELF.length} games`)).toBeInTheDocument();
    // Nothing to clear yet.
    expect(buttonsIn(sheet(), 'Clear all')).toEqual([]);
  });

  it('types the number of players in a box, with no pad of ours', () => {
    renderBar();
    fireEvent.click(filtersButton());
    const box = within(sheet()).getByRole('textbox', { name: 'Number of players' });
    // iOS's own number keypad types it: no pad of ours opens, as on the desktop.
    expect(box).toHaveAttribute('inputmode', 'numeric');
    expect(box).toHaveAttribute('pattern', '[0-9]*');
    fireEvent.focus(box);
    expect(
      within(sheet()).queryByLabelText('Number of players pad', { selector: '[role="group"]' }),
    ).not.toBeInTheDocument();
  });

  it('applies picks in the sheet and stays open', () => {
    renderBar();
    fireEvent.click(filtersButton());
    press(sheet(), /^Time/);
    fireEvent.click(within(sheet()).getByRole('radio', { name: 'Up to 15 min' }));
    fireEvent.change(within(sheet()).getByRole('textbox', { name: 'Number of players' }), { target: { value: '1' } });
    press(sheet(), 'Cards');
    press(sheet(), /^Sort/);
    fireEvent.click(within(sheet()).getByRole('radio', { name: 'Quickest First' }));
    expect(screen.getByRole('status')).toHaveTextContent('15|1|card-game|quick|or|');
    // Klondike, in the Card Deck, is the one solo card game in 15 minutes.
    expect(buttonIn(sheet(), 'Show 1 game')).toBeInTheDocument();
    expect(filtersButton()).toHaveTextContent('Filters · 3');
  });

  it('is a dialog the page can focus but Tab skips, and shows no count while the collection is still out', () => {
    render(
      <MemoryRouter>
        <CollectionFixture collectionStatus="loading" collection={[]}>
          <FilterProvider>
            <WishlistFixture>
              <FilterBar />
            </WishlistFixture>
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
    fireEvent.click(filtersButton());
    expect(sheet()).toHaveAttribute('tabindex', '-1');
    expect(within(sheet()).getByRole('button', { name: 'Show games' })).toBeInTheDocument();
  });

  it('folds a group shut with a count of its chosen keywords, and opens it again', () => {
    renderBar('/?k=party,word');
    fireEvent.click(filtersButton());
    const who = within(sheet()).getByRole('button', { name: /^Good for/ });
    expect(who).toHaveTextContent('1');
    // A group with none chosen shows no count, not a 0.
    expect(within(sheet()).getByRole('button', { name: /^Play style/ })).not.toHaveTextContent('0');
    fireEvent.click(who);
    expect(who).toHaveAttribute('aria-expanded', 'false');
    expect(within(sheet()).queryByRole('button', { name: 'Party' })).not.toBeInTheDocument();
    fireEvent.click(who);
    expect(within(sheet()).getByRole('button', { name: 'Party' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('closes on Done, the close button, Escape or the backdrop, handing focus back', () => {
    renderBar();
    fireEvent.click(filtersButton());
    press(sheet(), /^Show /);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(filtersButton()).toHaveFocus();

    fireEvent.click(filtersButton());
    press(sheet(), 'Close Filters');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(filtersButton());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(filtersButton()).toHaveFocus();

    fireEvent.click(filtersButton());
    fireEvent.click(document.querySelector('.pick-backdrop')!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes only an open Sort menu on Escape, leaving the sheet', () => {
    renderBar();
    fireEvent.click(filtersButton());
    const sort = within(sheet()).getByRole('button', { name: /^Sort/ });
    fireEvent.click(sort);
    expect(sort).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(sort, { key: 'Escape' });
    expect(sort).toHaveAttribute('aria-expanded', 'false');
    expect(sort).toHaveFocus();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // With no menu open, the same key closes the sheet.
    fireEvent.keyDown(sort, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shuts an open menu with the sheet, so it reopens with every menu closed', () => {
    renderBar();
    fireEvent.click(filtersButton());
    press(sheet(), /^Sort/);
    expect(within(sheet()).getByRole('button', { name: /^Sort/ })).toHaveAttribute('aria-expanded', 'true');
    press(sheet(), /^Show /);
    fireEvent.click(filtersButton());
    expect(within(sheet()).getByRole('button', { name: /^Sort/ })).toHaveAttribute('aria-expanded', 'false');
  });

  describe('on a touch inside the sheet', () => {
    const players = () => within(sheet()).getByRole('textbox', { name: 'Number of players' });

    it('puts the number pad away when the touch lands anywhere but on the box', () => {
      renderBar();
      fireEvent.click(filtersButton());
      players().focus();
      expect(players()).toHaveFocus();
      fireEvent.pointerDown(players());
      expect(players()).toHaveFocus();
      fireEvent.pointerDown(within(sheet()).getByRole('heading', { level: 2, name: 'Filters' }));
      expect(players()).not.toHaveFocus();
    });

    it('leaves focus on a button or the sheet itself, which are not typing', () => {
      renderBar();
      fireEvent.click(filtersButton());
      const close = within(sheet()).getByRole('button', { name: 'Close Filters' });
      close.focus();
      fireEvent.pointerDown(within(sheet()).getByRole('heading', { level: 2, name: 'Filters' }));
      expect(close).toHaveFocus();
      expect(sheet().ownerDocument.activeElement).toBe(close);
    });
  });

  it('keeps Tab inside the sheet', () => {
    renderBar('/?p=4');
    fireEvent.click(filtersButton());
    const close = within(sheet()).getByRole('button', { name: 'Close Filters' });
    const done = within(sheet()).getByRole('button', { name: /^Show / });
    // From the sheet itself, Tab goes in at the top and Shift+Tab at the bottom.
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(close).toHaveFocus();
    sheet().focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(done).toHaveFocus();
    // Past either end wraps around.
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(done).toHaveFocus();
  });

  it('holds the page still while open and lets it go on close', () => {
    renderBar();
    fireEvent.click(filtersButton());
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('clears the filters it counts, leaving the search, sort and keyword mode, and keeps focus inside', () => {
    renderBar('/?d=30&p=4&k=party&m=and&s=quick&q=cat');
    fireEvent.click(filtersButton());
    press(sheet(), 'Clear all');
    expect(screen.getByRole('status')).toHaveTextContent('all|0||quick|and|cat');
    expect(within(sheet()).queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
    expect(within(sheet()).getByRole('button', { name: /^Show / })).toHaveFocus();
    expect(filtersButton()).toHaveTextContent(/^Filters$/);
  });

  it('switches between matching any and all keywords', () => {
    renderBar('/?m=and');
    fireEvent.click(filtersButton());
    const sw = within(sheet()).getByRole('switch', { name: 'Match all filters' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(/\|or\|$/);
  });

  describe('closing after the list changed under it', () => {
    let top = 0;
    beforeEach(() => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return { top: this.id === 'collection' ? top : 0 } as DOMRect;
      });
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 3000 });
    });
    afterEach(() => {
      vi.restoreAllMocks();
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    });

    it('brings the section back up once the page is free to move', () => {
      top = -2500;
      renderBar();
      fireEvent.click(filtersButton());
      press(sheet(), /^Time/);
      fireEvent.click(within(sheet()).getByRole('radio', { name: 'Up to 15 min' }));
      press(sheet(), /^Show /);
      // First the lock puts the old offset back, then the section comes up.
      expect(vi.spyOn(window, 'scrollTo').mock.calls).toEqual([
        [{ top: 3000, behavior: 'instant' }],
        [{ top: 500, behavior: 'instant' }],
      ]);
    });

    it.each([
      ['leaves a gliding list to scroll with its own change', 'own', 1],
      ['still brings the wishlist up, which never glides', 'want', 2],
    ])('%s', (_, collection, scrolls) => {
      // A browser that can glide.
      Object.defineProperty(document, 'startViewTransition', { configurable: true, value: () => {} });
      vi.stubGlobal('CSS', { supports: () => true });
      stubMatchMedia((query) => !query.includes('reduced-motion'));
      top = -2500;
      renderBar(`/?c=${collection}`);
      fireEvent.click(filtersButton());
      press(sheet(), /^Time/);
      fireEvent.click(within(sheet()).getByRole('radio', { name: 'Up to 15 min' }));
      press(sheet(), /^Show /);
      expect(vi.spyOn(window, 'scrollTo')).toHaveBeenCalledTimes(scrolls);
      Reflect.deleteProperty(document, 'startViewTransition');
      vi.unstubAllGlobals();
    });

    it('leaves the page where it was when nothing changed, or the section is in view', () => {
      top = -2500;
      renderBar();
      fireEvent.click(filtersButton());
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(vi.spyOn(window, 'scrollTo').mock.calls).toEqual([[{ top: 3000, behavior: 'instant' }]]);

      vi.spyOn(window, 'scrollTo').mockClear();
      top = 40;
      fireEvent.click(filtersButton());
      fireEvent.change(within(sheet()).getByRole('textbox', { name: 'Number of players' }), { target: { value: '1' } });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(vi.spyOn(window, 'scrollTo').mock.calls).toEqual([[{ top: 3000, behavior: 'instant' }]]);
    });
  });

  it('counts the wishlist when it is the list in view', () => {
    renderBar('/?c=want');
    fireEvent.click(filtersButton());
    expect(within(sheet()).getByRole('button', { name: `Show ${WISHLIST.length} games` })).toBeInTheDocument();
  });
});
