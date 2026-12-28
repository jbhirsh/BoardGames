import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { Game } from '../data/types';
import GameCollection from '../components/GameCollection';
import FilterBar from '../components/FilterBar/FilterBar';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import type { FilterAction } from '../context/filterReducer';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { THREE_GAMES } from './helpers/wishlist';

/** `games` is THREE_GAMES where a test doesn't depend on how many games there are: 3 render faster than 30. */
function renderWithFilter(hidden = false, games?: Game[]) {
  return render(
    <MemoryRouter>
      <CollectionFixture {...(games && { collection: games })}>
        <FilterProvider>
          <div data-sticky-header />
          <FilterBar />
          <GameCollection hidden={hidden} />
        </FilterProvider>
      </CollectionFixture>
    </MemoryRouter>,
  );
}

function selectFirstKeyword() {
  fireEvent.click(screen.getByRole('button', { name: /Keywords/ }));
  const panel = document.querySelector('[data-dd="keywords"]')!;
  const option = panel.querySelector('button[aria-pressed]')!;
  fireEvent.click(option);
}

function stubHeaderHeight(px: number) {
  const header = document.querySelector('[data-sticky-header]') as HTMLElement;
  Object.defineProperty(header, 'offsetHeight', { value: px, configurable: true });
}

function stubSectionTop(px: number) {
  const section = document.querySelector('section')!;
  section.getBoundingClientRect = () =>
    ({ top: px, bottom: 0, left: 0, right: 0, height: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

describe('GameCollection scroll behavior', () => {
  const scrollToSpy = vi.fn();

  beforeEach(() => {
    scrollToSpy.mockReset();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;
    Object.defineProperty(window, 'scrollY', { value: 500, writable: true, configurable: true });
  });

  it('does not scroll on initial render', () => {
    renderWithFilter(false, THREE_GAMES);
    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('scrolls up when a filter changes and the collection header is hidden above the viewport', () => {
    renderWithFilter(false, THREE_GAMES);
    stubHeaderHeight(80);
    stubSectionTop(-200);

    selectFirstKeyword();

    expect(scrollToSpy).toHaveBeenCalled();
    const call = scrollToSpy.mock.calls[0][0] as { top: number; behavior: string };
    expect(call.top).toBe(500 + -200 - 80);
    expect(call.behavior).toBe('instant');
  });

  it('does not scroll a hidden section, whose geometry is meaningless', () => {
    renderWithFilter(true, THREE_GAMES);
    stubHeaderHeight(80);
    stubSectionTop(-200);

    selectFirstKeyword();

    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(document.querySelector('section')).toHaveAttribute('hidden');
    expect(document.querySelector('#collection')).toBeNull();
  });

  it('does not scroll when the collection header is already in view', () => {
    renderWithFilter(false, THREE_GAMES);
    stubHeaderHeight(80);
    stubSectionTop(200);

    selectFirstKeyword();

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('does not scroll when only the view mode changes', () => {
    renderWithFilter(false, THREE_GAMES);
    stubSectionTop(-200);

    fireEvent.click(screen.getByRole('button', { name: /Grid view/i }));

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('clamps scroll target to 0 when computed position is negative', () => {
    Object.defineProperty(window, 'scrollY', { value: 10, writable: true, configurable: true });
    renderWithFilter(false, THREE_GAMES);
    stubHeaderHeight(80);
    stubSectionTop(-5);

    selectFirstKeyword();

    expect(scrollToSpy).toHaveBeenCalled();
    const call = scrollToSpy.mock.calls[0][0] as { top: number };
    expect(call.top).toBe(0);
  });
});

describe('GameCollection scroll on a change of filters', () => {
  const scrollToSpy = vi.fn();
  let send: ReturnType<typeof useFilter>['dispatch'];

  function Dispatcher() {
    send = useFilter().dispatch;
    return null;
  }

  function renderScrolled() {
    render(
      <MemoryRouter>
        <CollectionFixture collection={THREE_GAMES}>
          <FilterProvider>
            <div data-sticky-header />
            <Dispatcher />
            <GameCollection />
          </FilterProvider>
        </CollectionFixture>
      </MemoryRouter>,
    );
    stubHeaderHeight(80);
    stubSectionTop(-200);
  }

  beforeEach(() => {
    scrollToSpy.mockReset();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;
    Object.defineProperty(window, 'scrollY', { value: 500, writable: true, configurable: true });
  });

  it.each<[string, FilterAction]>([
    ['players', { type: 'SET_PLAYERS', payload: 4 }],
    ['duration', { type: 'SET_DURATION', payload: 30 }],
    ['keyword mode', { type: 'SET_KEYWORD_MODE', payload: 'and' }],
    ['search', { type: 'SET_SEARCH', payload: 'cat' }],
    ['sort', { type: 'SET_SORT', payload: 'group' }],
    ['column sort', { type: 'SET_COLUMN_SORT', payload: 'players' }],
  ])('follows a change of %s', (_name, action) => {
    renderScrolled();
    act(() => send(action));
    expect(scrollToSpy).toHaveBeenCalledTimes(1);
  });

  it('follows each change once, and none that leaves the filters as they were', () => {
    renderScrolled();
    act(() => send({ type: 'SET_PLAYERS', payload: 4 }));
    // A new state object with the same filters: nothing to put back.
    act(() => send({ type: 'SET_PLAYERS', payload: 4 }));
    act(() => send({ type: 'CLEAR_FILTERS', payload: ['keywords'] }));
    act(() => send({ type: 'SET_VIEW', payload: 'grid' }));
    expect(scrollToSpy).toHaveBeenCalledTimes(1);
  });
});

describe('GameCollection view switch', () => {
  it('renders the list view by default and the grid view after toggling', () => {
    // Pins the grid/list conditional: ListView renders a <table>, GridView
    // `.games-grid`. ComingSoon follows it, so take the collection section's
    // table.
    renderWithFilter(false, THREE_GAMES);
    const collection = () => within(document.getElementById('collection')!);
    expect(collection().getByRole('table')).toBeInTheDocument();
    expect(document.querySelector('.games-grid')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Grid view/i }));

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(document.querySelector('.games-grid')).not.toBeNull();
  });
});

describe('GameCollection count', () => {
  it('says "game" for one and "games" for more', () => {
    renderWithFilter(
      false,
      SHELF.filter((g) => ['bananagrams', 'azul', 'catan'].includes(g.slug)),
    );
    expect(screen.getByText(/^\d+ games$/)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search games...'), { target: { value: 'Bananagrams' } });
    expect(screen.getByText('1 game')).toBeInTheDocument();
  });
});

describe('GameCollection on a phone', () => {
  beforeEach(() => {
    stubMatchMedia(true);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists a line a game for the list view, cards for the grid, and offers both', () => {
    renderWithFilter(false, THREE_GAMES);
    expect(document.querySelector('table.games-list')).toBeNull();
    expect(document.querySelector('.games-grid')).toBeNull();
    expect(screen.getByRole('button', { name: 'More about Azul' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Azul' }).closest('.line')).not.toBeNull();

    // One switch, named for where it goes.
    expect(screen.queryByRole('button', { name: 'Grid view' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show as cards' }));
    expect(document.querySelector('.games-grid .game-card')).not.toBeNull();
    expect(document.querySelector('.lines')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show as rows' }));
    expect(document.querySelector('.lines')).not.toBeNull();
  });

  it('keeps the heading to its title, count and view toggle: Pick for us and Own/Want are in the bar along the bottom', () => {
    renderWithFilter(false, THREE_GAMES);
    const header = document.querySelector('.sec-hd') as HTMLElement;
    expect(header).toHaveTextContent(/games/);
    expect(screen.queryByRole('button', { name: 'Pick for us' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Wishlist' })).not.toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'Show as cards' })).toBeInTheDocument();
  });
});

describe('GameCollection header', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers the random picker beside the count it picks from', () => {
    renderWithFilter(false, THREE_GAMES);
    const header = document.querySelector('.sec-hd') as HTMLElement;
    expect(header).toHaveTextContent(/games/);
    expect(screen.getByRole('button', { name: 'Pick for us' }).closest('.sec-hd')).toBe(header);
  });
  it('has the Own/Want toggle in its heading on a wide screen, and not on a phone, where the bar carries it', () => {
    renderWithFilter(false, THREE_GAMES);
    expect(
      within(document.querySelector('.sec-hd') as HTMLElement).getByRole('group', { name: 'Which games to show' }),
    ).toBeInTheDocument();
    cleanup();
    stubMatchMedia(true);
    renderWithFilter(false, THREE_GAMES);
    expect(screen.queryByRole('group', { name: 'Which games to show' })).not.toBeInTheDocument();
  });

  it('says nothing is wrong with a collection that loaded', () => {
    renderWithFilter(false, THREE_GAMES);
    expect(screen.queryByText(/didn't load/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
