import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import App, { HomePage } from '../App';
import { useFilter } from '../context/useFilter';
import type { FilterAction } from '../context/filterReducer';
import type { FilterState } from '../data/types';
import { FEW_WISHES, FEW_GAMES, answerWith } from './helpers/wishlist';
import { filterGames, filterWishlist } from '../utils/filterGames';
import { collapseFamilies } from '../utils/wishFamilies';
import { gameAnchor } from '../utils/heroCovers';
import { stubGraphql } from './helpers/graphqlFetch';
import { buttonIn, buttonsIn } from './helpers/buttons';
import { waitForHook } from './helpers/waitForHook';

// Cells, lines, pencils and wishlist links render once per parent render, so counting
// them counts parents.
const seen = vi.hoisted(() => ({ renders: new Map<string, number>() }));
const bump = (key: string) => seen.renders.set(key, (seen.renders.get(key) ?? 0) + 1);

// Cells and lines render once per row or line render.
vi.mock('../components/TableRowCells', async (importOriginal) => {
  const { default: TableRowCells } = await importOriginal<typeof import('../components/TableRowCells')>();
  return {
    default: (props: Parameters<typeof TableRowCells>[0]) => {
      bump(`game:${props.name}`);
      return <TableRowCells {...props} />;
    },
  };
});

vi.mock('../components/PhoneLine', async (importOriginal) => {
  const { default: PhoneLine } = await importOriginal<typeof import('../components/PhoneLine')>();
  return {
    default: (props: Parameters<typeof PhoneLine>[0]) => {
      bump(`game:${props.name}`);
      return <PhoneLine {...props} />;
    },
  };
});

// Cards have no actions, so their edit pencil counts renders.
vi.mock('../components/CardEditButton', async (importOriginal) => {
  const { default: Controls } = await importOriginal<typeof import('../components/CardEditButton')>();
  return {
    default: (props: Parameters<typeof Controls>[0]) => {
      bump(`game:${props.name}`);
      return <Controls {...props} />;
    },
  };
});

vi.mock('../components/WishPageLink', async (importOriginal) => {
  const { default: WishPageLink } = await importOriginal<typeof import('../components/WishPageLink')>();
  return {
    default: (props: Parameters<typeof WishPageLink>[0]) => {
      bump(`wish:${props.id}`);
      return <WishPageLink {...props} />;
    },
  };
});

vi.mock('../components/Hero', async (importOriginal) => {
  const { default: Hero } = await importOriginal<typeof import('../components/Hero')>();
  return {
    default: (props: Parameters<typeof Hero>[0]) => {
      bump('hero');
      return <Hero {...props} />;
    },
  };
});

// The store as the page last committed it, and a way to change it.
const probe = {} as { send: (action: FilterAction) => void; state: FilterState };
const send = (action: FilterAction) => probe.send(action);

function Probe() {
  const { state, dispatch } = useFilter();
  useEffect(() => {
    probe.send = dispatch;
    probe.state = state;
  });
  return null;
}

function renderHome(url: string) {
  const router = createMemoryRouter(
    [
      {
        element: <App />,
        children: [
          {
            path: '/',
            element: (
              <>
                <Probe />
                <HomePage />
              </>
            ),
          },
        ],
      },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
}

/** Waits until the hidden wishlist has its entries and their vote counts. */
async function settled() {
  await waitForHook(() => expect(document.querySelector('.wishlist [data-item-id]')).not.toBeNull());
  await waitForHook(() => expect(document.querySelector('[data-item-id] button[disabled]')).toBeNull());
}

/** How many times each counted thing rendered since `before`, leaving out the ones that didn't. */
function since(before: Map<string, number>) {
  return Object.fromEntries(
    [...seen.renders].flatMap(([key, n]) =>
      n - (before.get(key) ?? 0) > 0 ? [[key, n - (before.get(key) ?? 0)]] : [],
    ),
  );
}

const search = () =>
  within(document.querySelector('.filterbar') as HTMLElement).getByPlaceholderText('Search games...');

/** Five games, enough for every filter below to change what shows. */
const SLUGS = ['azul', 'catan', 'pandemic', 'ticket-to-ride', 'uno'];
const GAMES = FEW_GAMES.filter((g) => SLUGS.includes(g.slug));

/** The API, whose games query answers with `games`. */
const stubApi = (games: () => unknown) =>
  stubGraphql({
    Games: games,
    Session: () => ({ session: { admin: false } }),
    WishlistVotes: () => ({ wishlistVotes: { counts: [], myVotes: [] } }),
  });

beforeEach(() => {
  seen.renders.clear();
  // The wishlist is hidden in most tests, but still must not redraw. Wishes the filters below keep, and a
  // family, which is built once a vote.
  stubApi(() =>
    answerWith(
      GAMES.map((g) => g.slug),
      ['catan-seafarers', 'splendor', 'wingspan', 'wyrmspan'],
    ),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the counts these tests read', () => {
  it('counts the page as it opens, before any game is in', () => {
    stubApi(() => new Promise(() => {}));
    renderHome('/');
    expect(seen.renders.get('hero')).toBeGreaterThan(0);
  });

  it('counts each game it draws', async () => {
    stubApi(() => answerWith(['catan'], []));
    renderHome('/');
    await waitForHook(() => expect(seen.renders.get('game:Catan')).toBeGreaterThan(0));
  });

  it('counts each wish it draws', async () => {
    stubApi(() => answerWith(['catan'], ['splendor']));
    renderHome('/');
    await settled();
    expect(seen.renders.get('wish:splendor')).toBeGreaterThan(0);
  });
});

describe('what a filter change re-renders', () => {
  it.each(['/?q=catan', '/?q=catan&v=grid'])(
    'a search keystroke that changes no card leaves the cards, the hidden wishlist and the page alone (%s)',
    async (url) => {
      renderHome(url);
      await settled();
      expect(seen.renders.get('game:Catan')).toBeGreaterThan(0);
      const before = new Map(seen.renders);

      // A trailing space: a new search, the same games, no keyword lit.
      fireEvent.change(search(), { target: { value: 'catan ' } });
      expect(probe.state.search).toBe('catan ');
      expect(since(before)).toEqual({});
    },
  );

  it('a new sort moves the cards without redrawing any of them', async () => {
    renderHome('/?v=grid');
    await settled();
    const before = new Map(seen.renders);
    act(() => send({ type: 'SET_SORT', payload: 'long' }));
    expect([...document.querySelectorAll('#collection .card-name')].map((h) => h.textContent)).toEqual(
      filterGames(GAMES, probe.state).map((g) => g.name),
    );
    expect(since(before)).toEqual({});
  });

  it('a filter that changes a card redraws it', async () => {
    renderHome('/?q=catan');
    await settled();
    const before = new Map(seen.renders);

    // Catan's add-on seats differ, so filtering changes fits, catching
    // stale cards.
    act(() => send({ type: 'SET_PLAYERS', payload: 6 }));
    expect(since(before)['game:Catan']).toBeGreaterThan(0);
  });

  it('a search that lights a keyword lights it on the cards', async () => {
    renderHome('/?v=grid');
    await settled();
    const card = document.getElementById(gameAnchor(GAMES.find((g) => g.kw.includes('strategy'))!.slug))!;
    const pill = () => buttonIn(card, 'Strategy');
    expect(pill()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(search(), { target: { value: 'strat' } });
    expect(pill()).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('every filter change still reaches the visible list', () => {
  const shownGames = () =>
    buttonsIn(document.getElementById('collection')!, /^More about /).map((b) =>
      b.getAttribute('aria-label')!.replace('More about ', ''),
    );
  const shownCards = () =>
    [...document.getElementById('collection')!.querySelectorAll('.card-name')].map((h) => h.textContent);
  const expectedGames = () => filterGames(GAMES, probe.state).map((g) => g.name);

  describe.each<[string, FilterAction]>([
    ['players', { type: 'SET_PLAYERS', payload: 5 }],
    ['duration', { type: 'SET_DURATION', payload: 30 }],
    ['keyword', { type: 'TOGGLE_KEYWORD', payload: 'strategy' }],
    ['search', { type: 'SET_SEARCH', payload: 'co' }],
    ['sort', { type: 'SET_SORT', payload: 'long' }],
    ['column sort', { type: 'SET_COLUMN_SORT', payload: 'players' }],
    ['filters', { type: 'SET_FILTERS', payload: { duration: 60, players: 2 } }],
  ])('a change of %s', (_name, action) => {
    it.each([
      ['list', '', shownGames],
      ['grid', '&v=grid', shownCards],
    ])('in the %s', async (_view, param, shown) => {
      renderHome(`/?k=family${param}`);
      await settled();
      const before = shown();
      act(() => send(action));
      expect(shown()).toEqual(expectedGames());
      expect(shown()).not.toEqual(before);
    });
  });

  it('keyword mode', async () => {
    renderHome('/?k=strategy,family&d=60');
    await settled();
    act(() => send({ type: 'SET_KEYWORD_MODE', payload: 'and' }));
    expect(shownGames()).toEqual(expectedGames());
  });

  it('clearing one filter, then all of them', async () => {
    renderHome('/?k=family&d=30');
    await settled();
    const before = shownGames();
    act(() => send({ type: 'CLEAR_FILTERS', payload: ['duration'] }));
    expect(shownGames()).toEqual(expectedGames());
    expect(shownGames()).not.toEqual(before);
    act(() => send({ type: 'CLEAR_ALL' }));
    expect(shownGames()).toHaveLength(GAMES.length);
  });

  it('the wishlist, hidden until now, shows what the filters leave of it', async () => {
    stubApi(() =>
      answerWith(
        ['azul'],
        FEW_WISHES.map((w) => w.id),
      ),
    );
    renderHome('/');
    await settled();
    act(() => send({ type: 'SET_SEARCH', payload: 'the' }));
    act(() => send({ type: 'SET_COLLECTION', payload: 'want' }));
    const wished = [...document.getElementById('collection')!.querySelectorAll('[data-item-id]')].map((el) =>
      el.getAttribute('data-item-id'),
    );
    expect(wished).toEqual(
      collapseFamilies(filterWishlist(FEW_WISHES, probe.state), FEW_WISHES).items.map((w) => w.id),
    );
    expect(screen.getByText(`${wished.length} games`)).toBeInTheDocument();
  });
});
