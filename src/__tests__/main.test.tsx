import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, use, useContext, type Context } from 'react';
import type { Root } from 'react-dom/client';
import { screen, waitFor } from '@testing-library/react';
import { Outlet, useParams } from 'react-router';
import type { Auth } from '../hooks/useAuth';
import type { GamesData } from '../context/gamesContextValue';
import { SIGN_IN_TITLE } from '../data/signIn';
import { operations, stubGraphql } from './helpers/graphqlFetch';

// main.tsx runs on load, so each test sets the address and loads fresh. It
// adds routes; stand-ins show params (lazyPages.test.tsx covers real pages).
const state = vi.hoisted(() => ({
  /** While set, every page waits on it: its route's loading header shows. */
  loading: null as Promise<unknown> | null,
  /** A page that throws, for the router's error page. */
  broken: null as string | null,
  roots: [] as Root[],
  /** What main.tsx gave createRoot (#358). */
  rootOptions: undefined as Parameters<typeof import('react-dom/client').createRoot>[1],
  /** The owner session's context, as the fresh main.tsx's modules have it. */
  auth: null as Context<Auth> | null,
  /** The games query's context, likewise. */
  games: null as Context<GamesData> | null,
}));

vi.mock('../startSentry', () => ({}));
const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn(), tagVisit: vi.fn() }));
vi.mock('../client/sentry', () => sentry);
// The roots main.tsx makes, to unmount after each test.
vi.mock('react-dom/client', async (importOriginal) => {
  const client = await importOriginal<typeof import('react-dom/client')>();
  return {
    ...client,
    createRoot: (...args: Parameters<typeof client.createRoot>) => {
      state.rootOptions = args[1];
      const root = client.createRoot(...args);
      state.roots.push(root);
      return root;
    },
  };
});

const stand = vi.hoisted(() => (name: string) => {
  function Page() {
    const { slug, part } = useParams();
    const { admin } = useContext(state.auth!);
    if (state.loading) use(state.loading);
    if (state.broken === name) throw new Error(`${name} broke`);
    return <h1>{[name, slug, part, admin && 'admin'].filter(Boolean).join(' ')}</h1>;
  }
  return Page;
});
// Stands in for the layout with the answer in the context the fresh
// main.tsx reads (mocks outlive vi.resetModules).
vi.mock('../App', async () => {
  const { COMING_SOON, SHELF } = await import('./helpers/collection');
  const { readCards } = await import('../data/gameCards');
  const { SETUP_CARDS } = await import('../../test-fixtures/setupCards');
  function Layout() {
    const Games = state.games!;
    return (
      <Games.Provider
        value={{
          wishlist: [],
          bgg: new Map(),
          collection: SHELF,
          cards: readCards(SETUP_CARDS),
          comingSoon: COMING_SOON,
          collectionStatus: 'loaded',
          cardsStatus: 'loaded',
          loaded: true,
          failed: false,
          reload: () => {},
        }}
      >
        <div data-testid="layout">
          <Outlet />
        </div>
      </Games.Provider>
    );
  }
  return { default: Layout, HomePage: stand('HomePage') };
});
vi.mock('../lazyPages', () => ({
  RulesPage: stand('RulesPage'),
  ScoreCalculatorPage: stand('ScoreCalculatorPage'),
  TimerPage: stand('TimerPage'),
  FirstPlayerPage: stand('FirstPlayerPage'),
  SignInPage: stand('SignInPage'),
  EmailedDecisionPage: stand('EmailedDecisionPage'),
  PollPage: stand('PollPage'),
  WishPage: stand('WishPage'),
  PlaysPage: stand('PlaysPage'),
  PlayStatsPage: stand('PlayStatsPage'),
  DustyShelfPage: stand('DustyShelfPage'),
}));

/** Loads main.tsx afresh at `path`, rendering into a new #root. */
async function open(path: string) {
  window.history.replaceState(null, '', path);
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  state.auth = (await import('../context/authContextValue')).AuthContext;
  state.games = (await import('../context/gamesContextValue')).GamesContext;
  await act(async () => {
    await import('../main');
  });
}

beforeEach(() => {
  state.loading = null;
  state.broken = null;
  // Only /sign-in and the emailed links' pages ask after the owner's session.
  stubGraphql({ Session: () => ({ session: { admin: true } }) });
});

afterEach(() => {
  for (const root of state.roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  sentry.captureException.mockClear();
});

const heading = () => screen.findByRole('heading', { level: 1 });

describe('the routes', () => {
  it.each([
    ['/', 'HomePage'],
    ['/rules/catan', 'RulesPage catan'],
    ['/rules/catan/5-6-player-extension', 'RulesPage catan 5-6-player-extension'],
    ['/score/7-wonders', 'ScoreCalculatorPage 7-wonders'],
    ['/score/card-deck/hearts', 'ScoreCalculatorPage card-deck hearts'],
    ['/timer/poetry-for-neanderthals', 'TimerPage poetry-for-neanderthals'],
    ['/first', 'FirstPlayerPage'],
    ['/approve', 'EmailedDecisionPage'],
    ['/deny', 'EmailedDecisionPage'],
    ['/poll/0123456789abcdef', 'PollPage'],
    ['/plays', 'PlaysPage'],
    ['/stats', 'PlayStatsPage'],
    ['/shelf', 'DustyShelfPage'],
  ])('%s shows %s, inside the layout', async (path, page) => {
    await open(path);
    expect(await heading()).toHaveTextContent(page);
    expect(screen.getByTestId('layout')).toContainElement(screen.getByRole('heading'));
  });

  it.each([
    ['/sign-in', 'SignInPage'],
    ['/approve', 'EmailedDecisionPage'],
    ['/deny', 'EmailedDecisionPage'],
  ])("checks the owner's session for %s", async (path, page) => {
    await open(path);
    expect(await screen.findByRole('heading', { name: `${page} admin` })).toBeInTheDocument();
  });

  it.each([['/plays', 'PlaysPage']])(
    "asks after the owner's session for %s only in a browser that was hers",
    async (path, page) => {
      // An earlier page's answer marked this browser as hers.
      localStorage.removeItem('gameroom:owner');
      await open(path);
      expect((await heading()).textContent).toBe(page);
      expect(operations(vi.mocked(fetch)).map((op) => op.operationName)).toEqual(['Games', 'ApprovedCards']);
      localStorage.setItem('gameroom:owner', '1');
      await open(path);
      expect(await screen.findByRole('heading', { name: `${page} admin` })).toBeInTheDocument();
      localStorage.removeItem('gameroom:owner');
    },
  );

  it('sends the owner from the campaign’s address to the game’s rules, asking for the Campaign tab', async () => {
    localStorage.setItem('gameroom:owner', '1');
    await open('/campaign/hogwarts-battle');
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('RulesPage hogwarts-battle'),
    );
    expect(window.location.pathname).toBe('/rules/hogwarts-battle');
    expect(window.history).toHaveProperty('state.usr', { helper: 'campaign' });
    localStorage.removeItem('gameroom:owner');
  });

  it('shows a visitor not-found at the campaign’s address, asking for no session', async () => {
    localStorage.removeItem('gameroom:owner');
    await open('/campaign/hogwarts-battle');
    expect(await heading()).toHaveTextContent('This box is empty');
    expect(operations(vi.mocked(fetch)).map((op) => op.operationName)).toEqual(['Games', 'ApprovedCards']);
  });

  it('checks no session for the pages that need none, and asks the games query as it loads', async () => {
    await open('/first');
    expect(await heading()).toHaveTextContent('FirstPlayerPage');
    expect(operations(vi.mocked(fetch)).map((op) => op.operationName)).toEqual(['Games', 'ApprovedCards']);
  });

  it('shows the not-found page at an address that leads nowhere', async () => {
    await open('/no/such/page');
    expect(await heading()).toHaveTextContent('This box is empty');
    expect(screen.getByRole('link', { name: 'Browse the collection' })).toHaveAttribute('href', '/');
  });

  it('shows the error page, reporting the error, when a page throws', async () => {
    state.broken = 'ScoreCalculatorPage';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await open('/score/7-wonders');
    expect(await heading()).toHaveTextContent('Something went wrong');
    expect(sentry.captureException).toHaveBeenCalledWith(new Error('ScoreCalculatorPage broke'));
  });
});

describe("a page's loading header", () => {
  beforeEach(() => {
    state.loading = new Promise<never>(() => {});
  });

  // The header's words are laid out unseen (RouteFallback.tsx): the only heading is the unseen Loading.
  const header = async () => {
    expect(await screen.findByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Loading…']);
    return document.querySelector('header') as HTMLElement;
  };

  it.each([
    ['/rules/catan', 'Catan'],
    ['/score/7-wonders', 'Score Calculator'],
    ['/timer/poetry-for-neanderthals', 'Table Timer'],
    ['/first', 'Who goes first'],
    ['/sign-in', SIGN_IN_TITLE],
    ['/approve', 'Approve'],
    ['/deny', 'Deny'],
    ['/poll/0123456789abcdef', 'Game night'],
    ['/plays', 'History'],
    ['/stats', 'Play stats'],
    ['/shelf', 'The dusty shelf'],
  ])('%s shows the header of %s while its code loads', async (path, title) => {
    await open(path);
    expect(await header()).toHaveTextContent(title);
  });

  it("lays out the sign-in page's introduction too", async () => {
    await open('/sign-in');
    expect(await header()).toHaveTextContent(/Signed in, the wishlist shows/);
  });
});

describe("a page's frame", () => {
  const back = () => screen.queryByRole('link', { name: /^← .+$/ });

  it.each([
    ['/rules/catan', '/'],
    ['/score/7-wonders', '/rules/7-wonders'],
    ['/timer/poetry-for-neanderthals', '/rules/poetry-for-neanderthals'],
    ['/first', '/'],
    ['/sign-in', '/'],
    ['/approve', '/'],
    ['/poll/0123456789abcdef', '/'],
    ['/plays', '/'],
    ['/stats', '/plays'],
    ['/shelf', '/'],
  ])('%s keeps one Back link from its loading header to the page', async (path, href) => {
    let arrive!: () => void;
    state.loading = new Promise<void>((resolve) => (arrive = resolve));
    await open(path);
    expect(await screen.findByRole('status')).toHaveTextContent('Loading…');
    const before = back();
    expect(before).toHaveAttribute('href', href);
    await act(() => Promise.resolve(arrive()));
    expect(await heading()).toBeInTheDocument();
    // The same element, else a press across the loading and loaded Back
    // reaches neither.
    expect(back()).toBe(before);
  });

  it.each([
    ['/rules/no-such-game', 'RulesPage no-such-game'],
    ['/score/no-such-game', 'ScoreCalculatorPage no-such-game'],
    ['/score/7-wonders/no-such-part', 'ScoreCalculatorPage 7-wonders no-such-part'],
    ['/timer/catan', 'TimerPage catan'],
  ])('%s, which opens no page, gets no frame: its page draws the not-found page', async (path, page) => {
    await open(path);
    expect(await heading()).toHaveTextContent(page);
    expect(back()).toBeNull();
  });
});

describe("React's recoverable errors", () => {
  it('are reported to Sentry, tagged', async () => {
    await open('/');
    const error = new Error('hydration');
    state.rootOptions!.onRecoverableError!(error, { componentStack: '' });
    expect(sentry.captureException).toHaveBeenCalledExactlyOnceWith(error, { tags: { kind: 'recoverable' } });
  });
});

describe('the service worker', () => {
  /** Stands in navigator.serviceWorker, and the page's load listener main.tsx adds. */
  function serviceWorker(register: () => Promise<unknown>) {
    const container = { register: vi.fn(register), addEventListener: vi.fn() };
    Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
    const listen = vi.spyOn(window, 'addEventListener');
    const loaded = () => {
      for (const [type, listener] of listen.mock.calls) {
        if (type === 'load' && typeof listener === 'function') listener(new Event('load'));
      }
    };
    return { register: container.register, loaded };
  }

  afterEach(() => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  });

  it('is registered once the page has loaded, in production', async () => {
    vi.stubEnv('PROD', true);
    const { register, loaded } = serviceWorker(() => Promise.resolve({}));
    await open('/');
    expect(register).not.toHaveBeenCalled();
    loaded();
    expect(register).toHaveBeenCalledExactlyOnceWith('/sw.js');
  });

  it("leaves the page as it is when it can't be registered", async () => {
    vi.stubEnv('PROD', true);
    const { register, loaded } = serviceWorker(() => Promise.reject(new Error('blocked')));
    await open('/');
    loaded();
    expect(register).toHaveBeenCalledOnce();
    // A refusal main.tsx left unhandled would fail the run here.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await heading()).toHaveTextContent('HomePage');
  });

  it('is never registered in development, where it would serve old code over the dev server', async () => {
    vi.stubEnv('PROD', false);
    const { register, loaded } = serviceWorker(() => Promise.resolve({}));
    await open('/');
    loaded();
    expect(register).not.toHaveBeenCalled();
  });
});
