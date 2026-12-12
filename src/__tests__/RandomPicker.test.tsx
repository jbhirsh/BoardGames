import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams, useLocation, type Location } from 'react-router';
import { SHELF } from './helpers/collection';
import { rulesURL } from '../utils/urls';
import RandomPicker from '../components/RandomPicker';
import { pickRandom } from '../utils/pickRandom';
import { cameFromList } from '../utils/fromList';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';

describe('pickRandom', () => {
  const first = () => 0;
  const last = () => 0.999;

  it('throws on empty pool', () => {
    expect(() => pickRandom([], undefined, first)).toThrow('pool empty');
  });

  it('returns the only element when pool length is 1', () => {
    expect(pickRandom(['a'], undefined, last)).toBe('a');
    expect(pickRandom(['a'], 'a', last)).toBe('a');
  });

  it('never returns the excluded element, even at the last index', () => {
    const pool = ['a', 'b', 'c', 'd'];
    // Without exclude: uniform pick lands on the last element.
    expect(pickRandom(pool, undefined, last)).toBe('d');
    // With exclude='d': candidates = ['a','b','c'], uniform draw at 0.999 -> 'c'
    expect(pickRandom(pool, 'd', last)).toBe('c');
  });

  it('draws uniformly from the non-excluded candidates', () => {
    const pool = ['a', 'b', 'c'];
    // candidates excluding 'a' = ['b','c']; index 0 = 'b'
    expect(pickRandom(pool, 'a', first)).toBe('b');
  });

  it('excludes nothing when nothing is excluded, even an undefined item in the pool', () => {
    expect(pickRandom<string | undefined>([undefined, 'a'], undefined, first)).toBeUndefined();
    expect(pickRandom<string | undefined>(['a', undefined], undefined, last)).toBeUndefined();
  });

  it('falls back to the first pool element when every item equals exclude', () => {
    const pool = ['a', 'a', 'a'];
    expect(pickRandom(pool, 'a', last)).toBe('a');
  });
});

/** Stands in for the rules page, showing the state it was reached with. */
function RulesStub() {
  const location: Location<unknown> = useLocation();
  return <div data-from-list={String(cameFromList(location.state))}>rules page</div>;
}

function renderPicker(picker = <RandomPicker />) {
  return render(
    <MemoryRouter>
      <CollectionFixture>
        <FilterProvider>
          <FilterBar />
          {picker}
          <Routes>
            <Route path="/rules/:slug" element={<RulesStub />} />
            <Route path="*" element={null} />
          </Routes>
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

describe('RandomPicker', () => {
  let randomSpy: MockInstance<typeof Math.random>;

  beforeEach(() => {
    vi.useFakeTimers();
    randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    randomSpy.mockRestore();
    vi.useRealTimers();
  });

  it('renders enabled when games are available', () => {
    renderPicker();
    const btn = screen.getByRole('button', { name: /^Pick for us$/ });
    expect(btn).toBeEnabled();
  });

  it('is disabled when no games match the active filter', () => {
    renderPicker();
    const searchInput = screen.getByPlaceholderText('Search games...');
    fireEvent.change(searchInput, { target: { value: '__no_such_game__' } });

    expect(screen.getByRole('button', { name: /^Pick for us$/ })).toBeDisabled();
  });

  it('opens a modal showing a game when clicked, then resolves after spinning', () => {
    renderPicker();
    const btn = screen.getByRole('button', { name: /^Pick for us$/ });

    act(() => {
      fireEvent.click(btn);
    });

    // Modal opens immediately with an initial pick while spinning
    // aria-labelledby points at the eyebrow, so the dialog's name reflects the current state.
    expect(screen.getByRole('dialog', { name: /Spinning/ })).toBeInTheDocument();
    expect(screen.getByText('Spinning…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /View rules/ })).toBeNull();

    // Advance past the spin duration
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.queryByText('Spinning…')).toBeNull();
    // "Tonight, play — X" appears twice (visible eyebrow + sr-only live region).
    expect(screen.getAllByText(/^Tonight, play — /).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /View rules/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pick again/ })).toBeInTheDocument();
  });

  it('closes the modal when the close button is clicked', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));

    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the modal when the backdrop is clicked', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));

    const backdrop = document.querySelector('.pick-backdrop') as HTMLElement;
    act(() => fireEvent.click(backdrop));

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the modal when Escape is pressed', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('navigates to the rules page for the picked game', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));

    act(() => fireEvent.click(screen.getByRole('button', { name: /View rules/ })));

    expect(screen.getByText('rules page')).toBeInTheDocument();
    // Marked as leaving the list, so the rules page's Back returns to it.
    expect(screen.getByText('rules page')).toHaveAttribute('data-from-list', 'true');
  });

  it('respawns a new spin when Pick again is clicked', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByText('Spinning…')).toBeNull();

    act(() => fireEvent.click(screen.getByRole('button', { name: /Pick again/ })));
    expect(screen.getByText('Spinning…')).toBeInTheDocument();
  });

  it('returns focus to the trigger button when closed', () => {
    renderPicker();
    const trigger = screen.getByRole('button', { name: /^Pick for us$/ });
    act(() => fireEvent.click(trigger));
    act(() => vi.advanceTimersByTime(2000));

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(document.activeElement).toBe(trigger);
  });

  it('traps Tab focus inside the dialog', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));

    const pickAgain = screen.getByRole('button', { name: /Pick again/ });
    const viewRules = screen.getByRole('button', { name: /View rules/ });
    const closeBtn = screen.getByRole('button', { name: 'Close' });

    // Forward Tab from the last focusable should wrap to the first.
    closeBtn.focus();
    expect(document.activeElement).toBe(closeBtn);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(pickAgain);

    // Shift+Tab from the first focusable should wrap to the last.
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    });
    expect(document.activeElement).toBe(closeBtn);

    // Sanity: View rules sits between the two.
    expect(viewRules).toBeInTheDocument();
  });

  it('freezes on the last pick when the filter empties mid-spin', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    // Take a couple of ticks of the spin, then empty the filtered list.
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByText('Spinning…')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText('Search games...');
    act(() => fireEvent.change(searchInput, { target: { value: '__no_match__' } }));

    // Advance well past SPIN_MS. No throw, spin completes cleanly, dialog
    // stays open on the last-selected game.
    act(() => vi.advanceTimersByTime(2000));

    expect(screen.queryByText('Spinning…')).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // The reason reads from the list the pick came from, not the empty one.
    expect(screen.getByText(`One of ${SHELF.length} games`)).toBeInTheDocument();
  });

  it('keeps focus inside the dialog on initial Shift+Tab from the card', () => {
    renderPicker();
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));

    // When the dialog opens, focus is placed on the card div (tabIndex=-1).
    // Pressing Shift+Tab from there must not escape the dialog.
    const card = document.querySelector('.pick-card') as HTMLElement;
    const closeBtn = screen.getByRole('button', { name: 'Close' });
    const pickAgain = screen.getByRole('button', { name: /Pick again/ });

    expect(document.activeElement).toBe(card);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    });
    expect(document.activeElement).toBe(closeBtn);

    // Re-focus the card and verify forward Tab lands on the first focusable.
    card.focus();
    expect(document.activeElement).toBe(card);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(pickAgain);
  });

  it('pins the body while open and restores the scroll position on close', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Object.defineProperty(window, 'scrollY', { value: 420, configurable: true });
    // jsdom has no layout; a page with no scrollbar is as wide as its window.
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(window.innerWidth);

    try {
      renderPicker();
      fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ }));

      // position:fixed, not overflow alone — iOS ignores overflow for touch.
      expect(document.body.style.position).toBe('fixed');
      expect(document.body.style.top).toBe('-420px');
      expect(document.body.style.width).toBe('100%');

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });

      expect(document.body.style.position).toBe('');
      expect(document.body.style.top).toBe('');
      // Object form with 'instant': the legacy two-arg call would inherit
      // html{scroll-behavior:smooth} and animate the restore.
      expect(scrollTo).toHaveBeenCalledWith({ top: 420, behavior: 'instant' });
    } finally {
      scrollTo.mockRestore();
    }
  });

  it('puts the list back at its offset before leaving for the rules', () => {
    // Where the page is when each scroll happens: the list, or the rules.
    const scrolledOn: string[] = [];
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      scrolledOn.push(screen.queryByText('rules page') ? 'rules' : 'list');
    });
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true });

    try {
      renderPicker();
      fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ }));
      act(() => vi.advanceTimersByTime(2000));

      fireEvent.click(screen.getByRole('button', { name: /View rules/i }));

      // The router saves the list's offset for Back as the navigation
      // starts, so it must be restored (and the body unpinned) before then,
      // not after the rules page is up, where it would yank that page down.
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 900, behavior: 'instant' });
      expect(scrolledOn).toEqual(['list']);
      expect(screen.getByText('rules page')).toBeInTheDocument();
      expect(document.body.style.position).toBe('');
    } finally {
      scrollTo.mockRestore();
    }
  });

  it('offers View rules as the web search its Rules button makes for a game with no rulebook, not a page that would end on not-found', () => {
    const bare = { ...SHELF[0], rules: undefined, moreRules: undefined, subgames: undefined };
    render(
      <MemoryRouter>
        <CollectionFixture collection={[bare]}>
          <FilterProvider>
            <RandomPicker />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole('button', { name: /View rules/ })).toBeNull();
    const link = screen.getByRole('link', { name: 'View rules' });
    expect(link).toHaveAttribute('href', rulesURL(bare.name));
    expect(link).toHaveAttribute('target', '_blank');
  });
});

describe('RandomPicker picks something playable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function RulesProbe() {
    const { slug, part } = useParams();
    return <div>{`rules page ${slug}/${part ?? ''}`}</div>;
  }

  function renderAt(url: string) {
    return render(
      <MemoryRouter initialEntries={[url]}>
        <CollectionFixture>
          <FilterProvider>
            <RandomPicker />
            <Routes>
              <Route path="/rules/:slug/:part?" element={<RulesProbe />} />
              <Route path="*" element={null} />
            </Routes>
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
  }

  function spin() {
    act(() => fireEvent.click(screen.getByRole('button', { name: /^Pick for us$/ })));
    act(() => vi.advanceTimersByTime(2000));
  }

  it('seats a solo game as "1 player"', () => {
    renderAt('/?p=1&q=Klondike');
    spin();
    expect(screen.getByRole('dialog')).toHaveAccessibleName(/Klondike Solitaire$/);
    expect(screen.getByText('1 player')).toBeInTheDocument();
  });

  it('lands the Card Deck on one of its games and says so', () => {
    renderAt('/?q=Euchre');
    spin();
    const dialog = screen.getByRole('dialog');
    expect(dialog).not.toHaveAccessibleName(/Card Deck$/);
    expect(screen.getByText('Played with the Card Deck')).toBeInTheDocument();
    expect(screen.getByText('Tonight, play')).toBeInTheDocument();
    expect(screen.getByText('The only match')).toBeInTheDocument();
  });

  it('says how the pick fits the filters', () => {
    renderAt('/?p=4&d=15');
    spin();
    expect(screen.getByText(/^Fits 4 players · up to 15 min · (one of \d+ games|the only match)$/)).toBeInTheDocument();
  });

  it('names a single match as the only one', () => {
    renderAt('/?q=Azul');
    spin();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Tonight, play — Azul');
    expect(screen.getByText('The only match')).toBeInTheDocument();
  });

  it('works through the list before offering a game again', () => {
    renderAt('/?q=Ca');
    const names = new Set<string>();
    for (let i = 0; i < 3; i++) {
      spin();
      names.add(screen.getByRole('dialog').getAttribute('aria-label')!);
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    }
    // Math.random is pinned to 0, so only the "not offered yet" rule spreads the picks.
    expect(names.size).toBe(3);
  });

  it('explains why the button is off', () => {
    renderAt('/?q=__no_such_game__');
    expect(screen.getByRole('button', { name: /^Pick for us$/ })).toHaveAttribute(
      'title',
      'No games match your filters',
    );
  });

  it("lands on the game a search named, and opens that game's own rulebook tab", () => {
    renderAt('/?q=Euchre');
    spin();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Tonight, play — Euchre');
    act(() => fireEvent.click(screen.getByRole('button', { name: /View rules/ })));
    expect(screen.getByText('rules page card-deck/euchre')).toBeInTheDocument();
  });

  it('names an add-on with its game, and says so on the card', () => {
    const catan = SHELF.find((g) => g.slug === 'catan')!;
    const addon = catan.subgames!.find((s) => s.kind === 'expansion')!;
    renderAt(`/?q=${encodeURIComponent(addon.name)}`);
    spin();
    expect(screen.getByRole('dialog')).toHaveAccessibleName(`Tonight, play — Catan with the ${addon.name}`);
    expect(screen.getByText(`with the ${addon.name}`)).toBeInTheDocument();
  });

  it('starts the list over without repeating the game just shown', () => {
    renderAt('/?q=Ca');
    const shown: string[] = [];
    const total = SHELF.filter(
      (g) =>
        g.name.toLowerCase().includes('ca') ||
        g.desc.toLowerCase().includes('ca') ||
        (g.subgames ?? []).some((s) => s.name.toLowerCase().includes('ca')),
    ).length;
    for (let i = 0; i <= total; i++) {
      spin();
      shown.push(screen.getByRole('dialog').getAttribute('aria-label')!);
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    }
    // The pick after the list runs out isn't the last one shown.
    expect(shown[total]).not.toBe(shown[total - 1]);
  });
});

describe('RandomPicker in the phone bar', () => {
  it("carries the dice and the bar's size, and hides while the wishlist shows", () => {
    const { unmount } = renderPicker(<RandomPicker variant="bar" />);
    const button = screen.getByRole('button', { name: 'Pick for us' });
    expect(button).toHaveClass('pick-btn', 'phone-action');
    expect(button.querySelector('svg')).not.toBeNull();
    unmount();
    const { container } = renderPicker(<RandomPicker variant="bar" hidden />);
    expect(screen.queryByRole('button', { name: 'Pick for us' })).not.toBeInTheDocument();
    expect(container.querySelector('.phone-action')).toHaveAttribute('hidden');
  });
});

describe('RandomPicker spins, settles and starts over', () => {
  const POOL = SHELF.filter((g) => !g.subgames?.length).slice(0, 3);
  let random: MockInstance<typeof Math.random>;

  beforeEach(() => {
    vi.useFakeTimers();
    random = vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    random.mockRestore();
    vi.useRealTimers();
  });

  function renderAt(url = '/', collection = POOL, over: Partial<React.ComponentProps<typeof CollectionFixture>> = {}) {
    return render(
      <MemoryRouter initialEntries={[url]}>
        <CollectionFixture collection={collection} {...over}>
          <FilterProvider>
            <RandomPicker />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
  }
  const trigger = () => screen.getByRole('button', { name: /^Pick for us$/ });
  const pick = () => act(() => fireEvent.click(trigger()));
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  /** The name the card shows right now, spinning or settled. */
  const shownName = () => document.querySelector('.pick-card .pick-name')!.textContent;
  const liveRegion = () => document.querySelector('[aria-live="polite"][aria-atomic="true"]')!.textContent;

  it('flips through the games while it spins, never showing the same one twice running', () => {
    renderAt();
    pick();
    const first = shownName();
    advance(75);
    // Math.random is 0, so only leaving out the game just shown moves it on.
    const second = shownName();
    expect(second).not.toBe(first);
    advance(75);
    expect(shownName()).toBe(first);
  });

  it('opens on a game other than the one just offered when picking again', () => {
    renderAt();
    pick();
    const first = shownName();
    advance(2000);
    expect(screen.getByRole('dialog')).toHaveAccessibleName(`Tonight, play — ${first}`);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Pick again' })));
    expect(shownName()).not.toBe(first);
  });

  it('opens a pick after closing on a fresh start, not one that leaves out the last game shown', () => {
    renderAt();
    pick();
    const first = shownName();
    advance(2000);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    pick();
    expect(shownName()).toBe(first);
  });

  it('gives the card a tabindex of -1, so it can hold focus without being a stop', () => {
    renderAt();
    pick();
    expect(screen.getByRole('dialog')).toHaveAttribute('tabindex', '-1');
  });

  it('keeps one spin going: closing or leaving stops it, and picking again restarts it rather than adding another', () => {
    const setSpy = vi.spyOn(window, 'setTimeout');
    const clearSpy = vi.spyOn(window, 'clearTimeout');
    // The pending tick: the last timer the picker set for its tick.
    const pendingTick = () => {
      const i = setSpy.mock.calls.map((c) => c[1]).lastIndexOf(75);
      const { value }: { value: unknown } = setSpy.mock.results[i];
      return value;
    };
    const { unmount } = renderAt();
    pick();
    // Nothing was pending to stop at the first pick.
    expect(clearSpy).not.toHaveBeenCalledWith(null);
    advance(100);
    const first = pendingTick();
    clearSpy.mockClear();
    // The button is still there under the dialog: pressing it again sets the pending tick aside.
    pick();
    expect(clearSpy).toHaveBeenCalledWith(first);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    advance(2000);
    expect(screen.queryByText('Spinning…')).toBeNull();

    // Settled: nothing is pending, so closing stops nothing.
    clearSpy.mockClear();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(clearSpy).not.toHaveBeenCalled();

    pick();
    advance(100);
    const second = pendingTick();
    clearSpy.mockClear();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(clearSpy).toHaveBeenCalledWith(second);
    const ticks = setSpy.mock.calls.filter((c) => c[1] === 75).length;
    advance(3000);
    expect(setSpy.mock.calls.filter((c) => c[1] === 75).length).toBe(ticks);

    pick();
    advance(100);
    const third = pendingTick();
    clearSpy.mockClear();
    unmount();
    expect(clearSpy).toHaveBeenCalledWith(third);
  });

  it('settles on the tick that reaches the spin time, not one after', () => {
    renderAt();
    pick();
    // The clock jumps so the next tick comes exactly 1.4 seconds after the pick.
    vi.setSystemTime(Date.now() + 1325);
    advance(75);
    expect(screen.queryByText('Spinning…')).toBeNull();
  });

  it('is still spinning a tick before the spin time', () => {
    renderAt();
    pick();
    vi.setSystemTime(Date.now() + 1324);
    advance(75);
    expect(screen.getByText('Spinning…')).toBeInTheDocument();
  });

  it('works through every game before offering one again, then starts over without the one just shown', () => {
    // Math.random is 0.5: the middle of what is left. Three games P0 P1 P2 are
    // offered as P1, P2, P0; the fourth pick starts over from the others than P0.
    random.mockReturnValue(0.5);
    renderAt();
    const names: string[] = [];
    for (let i = 0; i < 4; i++) {
      pick();
      advance(2000);
      names.push(screen.getByRole('dialog').getAttribute('aria-label')!.replace('Tonight, play — ', ''));
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    }
    expect(new Set(names.slice(0, 3)).size).toBe(3);
    expect(names[3]).toBe(names[1]);
  });

  it('offers the only game again and again, without trouble', () => {
    renderAt('/', POOL.slice(0, 1));
    for (let i = 0; i < 3; i++) {
      pick();
      advance(2000);
      expect(screen.getByRole('dialog')).toHaveAccessibleName(`Tonight, play — ${POOL[0].name}`);
      act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    }
  });

  it('only announces a pick once it is settled, and not once it is closed', () => {
    renderAt();
    expect(liveRegion()).toBe('');
    pick();
    const first = shownName();
    expect(liveRegion()).toBe('');
    advance(2000);
    expect(liveRegion()).toBe(`Tonight, play — ${first}`);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Close' })));
    expect(liveRegion()).toBe('');
  });

  it('shows a spinning card its own game, never the add-on a settled pick before it had', () => {
    renderAt('/?q=Euchre', SHELF);
    pick();
    advance(2000);
    expect(screen.getByText('Played with the Card Deck')).toBeInTheDocument();
    const euchre = SHELF.find((g) => g.slug === 'card-deck')!.subgames!.find((s) => s.name === 'Euchre')!;
    const deck = SHELF.find((g) => g.slug === 'card-deck')!;
    expect(euchre.players).not.toBe(deck.players);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Pick again' })));
    expect(screen.getByText('Spinning…')).toBeInTheDocument();
    expect(screen.getByText(`${deck.players} players`)).toBeInTheDocument();
    expect(screen.queryByText('Played with the Card Deck')).not.toBeInTheDocument();
  });

  it('keeps what it settled on when Pick again is pressed after the filters left nothing', () => {
    render(
      <MemoryRouter>
        <CollectionFixture collection={POOL}>
          <FilterProvider>
            <FilterBar />
            <RandomPicker />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
    pick();
    const first = shownName();
    advance(2000);
    act(() => fireEvent.change(screen.getByPlaceholderText('Search games...'), { target: { value: '__nothing__' } }));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Pick again' })));
    expect(screen.queryByText('Spinning…')).toBeNull();
    expect(screen.getByRole('dialog')).toHaveAccessibleName(`Tonight, play — ${first}`);
  });

  it('says what a pick fits: the players alone, the time alone, and both', () => {
    const { unmount } = renderAt('/?p=4');
    pick();
    advance(2000);
    expect(screen.getByText(/^Fits 4 players · (one of \d+ games|the only match)$/)).toBeInTheDocument();
    unmount();
    const duration = renderAt('/?d=15', SHELF);
    pick();
    advance(2000);
    expect(screen.getByText(/^Fits up to 15 min · (one of \d+ games|the only match)$/)).toBeInTheDocument();
    duration.unmount();
    renderAt('/', POOL);
    pick();
    advance(2000);
    expect(screen.getByText(`One of ${POOL.length} games`)).toBeInTheDocument();
  });

  it("seats a game of more than one as its players, and a header button has neither the bar's dice nor its size", () => {
    renderAt('/?q=Azul', SHELF);
    pick();
    advance(2000);
    const azul = SHELF.find((g) => g.name === 'Azul')!;
    expect(azul.players).not.toBe('1');
    expect(screen.getByText(`${azul.players} players`)).toBeInTheDocument();
    expect(trigger().querySelector('svg')).toBeNull();
    expect(trigger()).not.toHaveClass('phone-action');
  });

  it('blames the filters for a disabled button only once the collection is in', () => {
    renderAt('/', [], { collectionStatus: 'loading' });
    expect(trigger()).toBeDisabled();
    expect(trigger()).not.toHaveAttribute('title');
  });
});
