import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import RulesPage from '../components/RulesPage';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import WishPage from '../components/WishPage';
import Wishlist from '../components/Wishlist';
import { FilterProvider } from '../context/FilterContext';
import { WishlistProvider } from '../context/WishlistContext';
import { isPlayable, readCards } from '../data/gameCards';
import { scorePadFor } from '../data/scoreCalculators';
import { SCORE_PAD_CARDS } from '../../test-fixtures/scorePadCards';
import CardEditButton from '../components/CardEditButton';
import { AuthContext } from '../context/authContextValue';
import { GamesProvider } from '../context/GamesContext';
import { GamesContext } from '../context/gamesContextValue';
import { useGames } from '../context/useGames';
import { GAMES } from '../sw/shell';
import { CARDS_KEY, GAMES_KEY } from '../utils/offline';
import { opensFirstPlayer, opensRulesPage, opensTimer } from '../utils/subPages';
import { SHELF } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { operations, stubGraphql } from './helpers/graphqlFetch';
import { TABBED } from './helpers/tabbed';
import { gamesAnswer, WISHLIST } from './helpers/wishlist';

/** The worker's cache of answers, holding an earlier visit's games (`wishlist` long) and cards. */
function stubSaved(games: unknown) {
  const saved = new Map([
    [GAMES_KEY, Response.json({ data: { games } })],
    [CARDS_KEY, Response.json({ data: { approvedCards: [] } })],
  ]);
  vi.stubGlobal('caches', {
    has: (name: string) => Promise.resolve(name === GAMES),
    open: () =>
      Promise.resolve({ match: (key: string) => Promise.resolve(saved.get(key)?.clone()), put: async () => {} }),
  });
}

function Probe() {
  const games = useGames();
  return (
    <p>
      {games.collectionStatus} {games.wishlist.length} {games.stale ? 'saved' : 'fresh'}, cards {games.cardsStatus}
      {games.savedOnly && ', saved copy only'}
    </p>
  );
}

const renderProbe = () =>
  render(
    <GamesProvider>
      <Probe />
    </GamesProvider>,
  );

/** A games query that answers when told to. */
function heldGames() {
  let answer!: (games: unknown) => void;
  let fail!: (error: Error) => void;
  const held = new Promise((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  stubGraphql({ Games: () => held, ApprovedCards: () => ({ approvedCards: [] }) });
  return {
    answer: (games: unknown) => act(() => Promise.resolve(answer(games))),
    fail: () => act(() => Promise.resolve(fail(new Error()))),
  };
}

const NO_GAMES = {
  wishlist: [],
  bgg: new Map(),
  collection: [],
  comingSoon: [],
  cardsStatus: 'loaded' as const,
  collectionStatus: 'loaded' as const,
  loaded: true,
  failed: false,
  reload: () => {},
};

const ONE = () => ({ ...gamesAnswer().games, wishlist: gamesAnswer().games.wishlist.slice(0, 1) });

describe("a returning visitor's games", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the saved games while the fresh answer is out, then the fresh one', async () => {
    stubSaved(ONE());
    const games = heldGames();
    renderProbe();
    expect(await screen.findByText('loaded 1 saved, cards loaded, saved copy only')).toBeInTheDocument();
    await games.answer(gamesAnswer());
    expect(await screen.findByText(`loaded ${WISHLIST.length} fresh, cards loaded`)).toBeInTheDocument();
  });

  it('keeps the saved games, no longer awaiting others, when the fresh ask fails', async () => {
    stubSaved(ONE());
    const games = heldGames();
    renderProbe();
    expect(await screen.findByText('loaded 1 saved, cards loaded, saved copy only')).toBeInTheDocument();
    await games.fail();
    expect(await screen.findByText('loaded 1 fresh, cards loaded, saved copy only')).toBeInTheDocument();
  });

  it('counts saved cards as saved only when their own ask fails', async () => {
    stubSaved(ONE());
    stubGraphql({
      Games: () => ({ games: gamesAnswer().games }),
      ApprovedCards: () => {
        throw new Error();
      },
    });
    renderProbe();
    expect(
      await screen.findByText(`loaded ${WISHLIST.length} fresh, cards loaded, saved copy only`),
    ).toBeInTheDocument();
  });

  it('ignores a saved answer this build cannot read', async () => {
    stubSaved({ wishlist: [], bgg: [] });
    heldGames();
    renderProbe();
    expect(await screen.findByText('loading 0 fresh, cards loaded')).toBeInTheDocument();
  });

  it('shows no edit pencil on a saved copy, whose sheet would write old values back', () => {
    const owner = { admin: true, loaded: true, refresh: async () => {} };
    const pencil = (savedOnly: boolean) => (
      <AuthContext.Provider value={owner}>
        <GamesContext.Provider value={{ ...NO_GAMES, savedOnly }}>
          <CardEditButton name="Azul" target={() => ({}) as never} />
        </GamesContext.Provider>
      </AuthContext.Provider>
    );
    const { rerender } = render(pencil(true));
    expect(screen.queryByRole('button', { name: 'Edit Azul' })).not.toBeInTheDocument();
    rerender(pencil(false));
    expect(screen.getByRole('button', { name: 'Edit Azul' })).toBeInTheDocument();
  });

  it('calls no page missing while only a saved answer is in', () => {
    const answer = { collection: [], comingSoon: [], collectionStatus: 'loaded' as const, cards: new Map() };
    for (const opens of [opensRulesPage, opensFirstPlayer, opensTimer]) {
      expect(opens('new-game', { ...answer, stale: true })).toBe(true);
      expect(opens('new-game', answer)).toBe(false);
    }
  });
});

/** A page at `path`, over a games answer that is a saved copy when `over` says `stale`. */
function renderPage(path: string, route: string, element: React.ReactElement, over = {}) {
  return render(
    <CollectionFixture {...over}>
      <MemoryRouter initialEntries={[path]}>
        <FilterProvider>
          <Routes>
            <Route path={route} element={element} />
          </Routes>
        </FilterProvider>
      </MemoryRouter>
    </CollectionFixture>,
  );
}

const loading = () => screen.queryByRole('status');

describe('a page a saved copy cannot fill', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('waits for a rulebook the saved games lack, and draws one they hold', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, headers: new Headers() } as Response);
    const rules = (path: string) =>
      renderPage(path, '/rules/:slug/:part?', <RulesPage />, { collection: TABBED, stale: true });
    const lacking = rules('/rules/catan/not-saved-yet');
    expect(loading()).toBeInTheDocument();
    const helper = () => screen.getByText('Rule Helper', { selector: 'button' });
    expect(screen.queryByText('Rule Helper', { selector: 'button' })).not.toBeInTheDocument();
    lacking.unmount();
    rules('/rules/catan');
    await waitFor(helper);
  });

  const stored = () => {
    const cards = readCards(SCORE_PAD_CARDS);
    const game = SHELF.find(
      (g) => scorePadFor(g.slug, undefined) === undefined && isPlayable(cards.get(g.slug)?.calculator),
    )!;
    return { cards, slug: game.slug };
  };
  const score = (slug: string, over: object) =>
    renderPage(`/score/${slug}`, '/score/:slug', <ScoreCalculatorPage />, over);

  it('holds a score pad as loading only while its card may still come', () => {
    const { cards, slug } = stored();
    const none = new Map<string, never>();
    const cases: [string, object, boolean][] = [
      [slug, { stale: true, cards: none }, true],
      [slug, { cardsStatus: 'loading', cards: none }, true],
      [slug, { cardsStatus: 'failed', cards: none }, false],
      [slug, { stale: true, cards }, false],
      ['7-wonders', { stale: true, cards: none }, false],
    ];
    for (const [game, over, waits] of cases) {
      const page = score(game, over);
      expect(!!loading(), `${game} ${Object.keys(over).join()}`).toBe(waits);
      page.unmount();
    }
  });

  it('calls a wishlist game missing only once a fresh answer is in without it', () => {
    const page = (
      <WishlistProvider>
        <WishPage />
      </WishlistProvider>
    );
    const wish = (over: object) => renderPage('/wish/not-saved-yet', '/wish/:id', page, over);
    for (const over of [{ stale: true }, { loaded: false }]) {
      const waiting = wish(over);
      expect(screen.queryByRole('heading', { name: 'This box is empty' })).not.toBeInTheDocument();
      waiting.unmount();
    }
    wish({});
    expect(screen.getByRole('heading', { name: 'This box is empty' })).toBeInTheDocument();
  });

  it('asks for no votes while the wishlist shown is a saved copy', async () => {
    stubSaved(ONE());
    const asked = stubGraphql({
      Games: () => new Promise(() => {}),
      ApprovedCards: () => ({ approvedCards: [] }),
      WishlistVotes: () => ({ wishlistVotes: { counts: [], myVotes: [] } }),
    });
    render(
      <MemoryRouter initialEntries={['/?c=want']}>
        <GamesProvider>
          <FilterProvider>
            <WishlistProvider>
              <Wishlist hidden={false} />
            </WishlistProvider>
          </FilterProvider>
        </GamesProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(ONE().wishlist[0].name)).toBeInTheDocument();
    expect(operations(asked).map((o) => o.operationName)).not.toContain('WishlistVotes');
  });
});
