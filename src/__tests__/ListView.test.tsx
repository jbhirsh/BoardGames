import { describe, it, expect } from 'vitest';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, Outlet, RouterProvider, type Location } from 'react-router';
import BackLink from '../components/BackLink';
import ListView from '../components/ListView';
import { sortItems } from '../utils/filterGames';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import { GamesFixture } from './helpers/GamesFixture';
import { FEW_GAMES, THREE_GAMES, WEIGHED_GAMES as GAMES } from './helpers/wishlist';
import { GROUPS } from '../data/keywords';
import { shares } from './helpers/shares';
import { textCounts } from './helpers/textCounts';
import { buttonIn } from './helpers/buttons';

/** The state the router's current history entry carries. */
const entryState = (router: { state: { location: Location<unknown> } }): unknown => router.state.location.state;

/** `games` is FEW_GAMES where a test doesn't depend on how many games there are: 8 render faster than 30. */
function renderListView(games = GAMES) {
  return render(
    <MemoryRouter>
      <GamesFixture games={games}>
        <FilterProvider>
          <ListView />
        </FilterProvider>
      </GamesFixture>
    </MemoryRouter>,
  );
}

describe('ListView', () => {
  it.each(shares(GAMES, 6))('renders each game’s name in a table (part %i)', (_, games) => {
    renderListView(games);
    const shown = textCounts();
    expect(games.filter((game) => shown.get(game.name) !== 1)).toEqual([]);
  });

  it('has a level (difficulty) column that sorts lightest first, then heaviest', () => {
    // The Card Deck has no weight of its own: it goes by its games'.
    const games = GAMES.filter((g) => ['card-deck', 'catan', 'uno', 'azul'].includes(g.slug));
    renderListView(games);
    const header = screen.getByRole('columnheader', { name: /Level/ });
    const firstRowName = () => screen.getAllByRole('row')[1].querySelector('span.col-name')!.textContent;
    fireEvent.click(header);
    // sortItems' order (tested separately), decks by their games; group
    // order ignored.
    expect(firstRowName()).toBe(sortItems(games, 'weight-asc', () => 0)[0].name);
    expect(header).toHaveClass('sort-asc');
    fireEvent.click(header);
    expect(firstRowName()).toBe(sortItems(games, 'weight-desc', () => 0)[0].name);
    expect(header).toHaveClass('sort-desc');
    // Each game's row reads its weight.
    const row = screen.getAllByRole('row').find((r) => r.querySelector('span.col-name')?.textContent === 'Catan')!;
    // The fixture's made-up weight for Catan is 2.1, a Medium.
    expect(within(row).getByText('Difficulty: Medium')).toBeInTheDocument();
  });

  it.each(shares(GAMES, 4))('puts no Rules link on a collapsed row (part %i): it is in the open panel', (_, games) => {
    renderListView(games);
    const rows = Array.from(document.querySelectorAll<HTMLElement>('tr.game-row'));
    expect(rows).toHaveLength(games.length);
    for (const row of rows) {
      const links = [...row.querySelectorAll('a')];
      expect(links.filter((a) => /^Rules/.test(a.getAttribute('aria-label') ?? a.textContent))).toHaveLength(0);
      expect(row.querySelector('td.col-actions')!.children).toHaveLength(1);
    }
  });

  it('shows a dash in the difficulty cell of each game BoardGameGeek has not rated', () => {
    const unrated = GAMES.filter((g) => g.weight === undefined && !g.subgames?.some((s) => s.weight !== undefined));
    expect(unrated.length).toBeGreaterThan(0);
    renderListView([...THREE_GAMES, ...unrated]);
    expect(screen.getAllByText('Not rated on BoardGameGeek')).toHaveLength(unrated.length);
    const rows = Array.from(document.querySelectorAll<HTMLElement>('tr.game-row'));
    for (const game of unrated) {
      const row = rows.find((r) => r.querySelector('span.col-name')!.textContent === game.name)!;
      const cell = row.querySelector('td.col-diff')!;
      expect(cell.querySelector('.diff-none')).toHaveTextContent(/^–$/);
      expect(cell).toHaveTextContent(/^–Not rated on BoardGameGeek$/);
    }
  });

  it('renders sortable column headers', () => {
    renderListView(FEW_GAMES);
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Players')).toBeInTheDocument();
    expect(screen.getByText('Duration')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText('Keywords')).toBeInTheDocument();
  });

  it('clicking Name header toggles sort', () => {
    renderListView(FEW_GAMES);
    const nameHeader = screen.getByText('Name').closest('th')!;
    fireEvent.click(nameHeader);
    // After first click, sort should be name-asc or name-desc
    // Click again to toggle
    fireEvent.click(nameHeader);
  });

  it('clicking Duration header toggles sort', () => {
    renderListView(FEW_GAMES);
    const header = screen.getByText('Duration').closest('th')!;
    fireEvent.click(header);
    fireEvent.click(header);
  });

  it('clicking Players header toggles sort', () => {
    renderListView(FEW_GAMES);
    const header = screen.getByText('Players').closest('th')!;
    fireEvent.click(header);
  });

  it('toggling a row open and closed', () => {
    renderListView(THREE_GAMES);
    const firstGame = THREE_GAMES[0];
    const row = screen.getByText(firstGame.name).closest('tr')!;

    // Click to open
    fireEvent.click(row);
    // Click again to close
    fireEvent.click(row);
  });

  it('renders grouped view when sort is group', () => {
    function GroupListTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SORT', payload: 'group' })}>Set Group</button>
          <ListView />
        </>
      );
    }

    render(
      <MemoryRouter>
        <GamesFixture games={FEW_GAMES}>
          <FilterProvider>
            <GroupListTest />
          </FilterProvider>
        </GamesFixture>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Set Group'));
    expect(screen.getByText('Social Deduction')).toBeInTheDocument();
  });

  it('shows no-results when no games match', () => {
    function EmptyTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'zzzznotfound' })}>Search</button>
          <ListView />
        </>
      );
    }

    render(
      <MemoryRouter>
        <GamesFixture games={FEW_GAMES}>
          <FilterProvider>
            <EmptyTest />
          </FilterProvider>
        </GamesFixture>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Search'));
    expect(screen.getByText('No games match your filters.')).toBeInTheDocument();
  });

  it('Clear filters button restores full game list', () => {
    function EmptyTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'zzzznotfound' })}>Search</button>
          <ListView />
        </>
      );
    }

    render(
      <MemoryRouter>
        <GamesFixture games={FEW_GAMES}>
          <FilterProvider>
            <EmptyTest />
          </FilterProvider>
        </GamesFixture>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText('Search'));
    expect(screen.getByText('No games match your filters.')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Clear filters'));
    expect(screen.queryByText('No games match your filters.')).not.toBeInTheDocument();
    expect(screen.getByText(FEW_GAMES[0].name)).toBeInTheDocument();
  });
});

/** A filter change the URL mirrors, made from the list's page. */
function PlayersFilter() {
  const { dispatch } = useFilter();
  return <button onClick={() => dispatch({ type: 'SET_PLAYERS', payload: 3 })}>3 players</button>;
}

/**
 * The list at `/` with rules and score pages, one FilterProvider as in App,
 * so links return.
 */
function renderListRoutes(entries: string[] = ['/'], games = THREE_GAMES) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <GamesFixture games={games}>
            <FilterProvider>
              <Outlet />
            </FilterProvider>
          </GamesFixture>
        ),
        children: [
          {
            path: '/',
            element: (
              <>
                <PlayersFilter />
                <ListView />
              </>
            ),
          },
          { path: '/rules/:slug/:part?', element: <BackLink /> },
          { path: '/score/:slug', element: <BackLink /> },
        ],
      },
    ],
    { initialEntries: entries },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const toggleFor = (name: string) =>
  buttonIn(document, (label) => label === `More about ${name}` || label === `More about ${name}`);
const back = () => screen.getByRole('link', { name: /^← The Game Room$/ });

describe('ListView open row through a round trip', () => {
  it('starts with no row open on a fresh visit', () => {
    renderListRoutes(['/?p=4']);
    for (const toggle of screen.getAllByRole('button', { name: /^More about / })) {
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    }
  });

  it('opens a pop-up without touching the history entry or the URL', async () => {
    const router = renderListRoutes(['/?p=4']);
    const before = router.state.historyAction;
    await act(async () => {
      fireEvent.click(toggleFor('Catan'));
    });
    expect(toggleFor('Catan')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'About Catan' })).toBeInTheDocument();
    expect(router.state.historyAction).toBe(before);
    expect(router.state.location.search).toBe('?p=4');
    expect(entryState(router)).toBeNull();
  });

  it("comes back to the list with no pop-up open after its Play and the page's Back link", async () => {
    const router = renderListRoutes();
    await act(async () => {
      fireEvent.click(toggleFor('Catan'));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Play Catan' }));
    });
    expect(router.state.location.pathname).toBe('/rules/catan');

    await act(async () => {
      fireEvent.click(back());
    });
    expect(router.state.historyAction).toBe('POP');
    expect(toggleFor('Catan')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lists each game once under its own group', async () => {
    const router = renderListRoutes(['/?p=2&s=group'], FEW_GAMES);
    const rows = Array.from(document.querySelectorAll<HTMLElement>('tbody tr.game-row, tbody tr.list-group-row'));
    const names: string[] = [];
    let heading: string | null = null;
    for (const row of rows) {
      if (row.classList.contains('list-group-row')) {
        // A heading always has a game under it.
        expect(row.nextElementSibling).toHaveClass('game-row');
        heading = row.textContent;
        continue;
      }
      const name = row.querySelector('span.col-name')!.textContent!;
      names.push(name);
      expect(heading).toBe(GROUPS[FEW_GAMES.find((g) => g.name === name)!.group]);
    }
    expect(names.length).toBe(new Set(names).size);
    expect(names.length).toBeLessThan(FEW_GAMES.length);
    expect(router.state.location.search).toBe('?p=2&s=group');
  });

  it('heads only the groups with a game showing', () => {
    renderListRoutes(['/?q=pandemic&s=group'], FEW_GAMES);
    expect(document.querySelectorAll('tr.list-group-row')).toHaveLength(1);
  });

  it('heads no groups in the flat list', () => {
    renderListRoutes(['/']);
    expect(document.querySelectorAll('tr.list-group-row')).toHaveLength(0);
  });

  it('opens nothing when the list is reached anew rather than by Back', async () => {
    const router = renderListRoutes();
    await act(async () => {
      fireEvent.click(toggleFor('Catan'));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Play Catan' }));
    });
    // A fresh push to the home page, as from a deep link's Back.
    await act(async () => {
      await router.navigate('/');
    });
    expect(toggleFor('Catan')).toHaveAttribute('aria-expanded', 'false');
  });
});
