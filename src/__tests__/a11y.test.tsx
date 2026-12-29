import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import type { RunOptions } from 'axe-core';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import App, { HomePage } from '../App';
import { fill, showResults } from './helpers/scoreSheet';
import { startPad } from './helpers/startPad';
import ScoreCalculatorPage from '../components/ScoreCalculatorPage';
import SignInPage from '../components/SignInPage';
import RulesPage from '../components/RulesPage';
import SaveOffline from '../components/SaveOffline';
import ListView from '../components/ListView';
import { FilterProvider } from '../context/FilterContext';
import { WISHLIST, answerWith } from './helpers/wishlist';
import { collectionIn, SHELF } from './helpers/collection';
import { CollectionFixture, GamesFixture } from './helpers/GamesFixture';
import { shares } from './helpers/shares';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { graphqlFetch } from './helpers/graphqlFetch';
import { AuthContext } from '../context/authContextValue';
import type { AuthOutcome } from '../client/auth';

// Only states the visual run's WebKit axe never opens (ci#317). These are the version pager, box-after-box
// rules page and in-card paging. Also the list-row pop-up, offline item and open phone line.
expect.extend(matchers);

// Better Auth's client (client/auth.ts), for the sign-in page's states.
const authClient = vi.hoisted(() => ({
  signInWithGoogle: vi.fn<() => Promise<AuthOutcome>>(),
  signInWithPasskey: vi.fn<() => Promise<AuthOutcome>>(),
  addPasskey: vi.fn<() => Promise<AuthOutcome>>(),
  signOut: vi.fn<() => Promise<AuthOutcome>>(),
  signedInEmail: vi.fn<() => Promise<string | null>>(),
}));
vi.mock('../client/auth', () => authClient);

// color-contrast needs real layout, which jsdom does not compute; skip it.
// Axe describes only the violations, not each element that passes: the matcher reads nothing else.
const axeOptions: RunOptions = { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } };
// Axe compiles its rules on its first scan. Done here, no one test waits for it.
const { violations, passes, incomplete, inapplicable } = await axe(document.createElement('main'), {
  rules: axeOptions.rules,
});
const everyRule = [violations, passes, incomplete, inapplicable].flat().map((rule) => rule.id);
/** The rules of a full scan, in two shares. A large page has a test for each: together, one full scan. */
const RULES = shares(everyRule, 2);
/** In four, for the largest pages: the phone's lists and the score pads. */
const LARGE_RULES = shares(everyRule, 4);
const only = (rules: string[]): RunOptions => ({
  resultTypes: ['violations'],
  runOnly: { type: 'rule', values: rules },
});

// Full-page axe in jsdom flakes past 5s on CI. A timeout cascades: "Axe
// is already running" next.
const TIMEOUT_MS = 30_000;
// The signed-in wishlist is heaviest: ~23s alone under coverage (7s load,
// 16s axe). Parallel pre-push runs tip it past 30s.
const OWNER_TIMEOUT_MS = 60_000;

/** Few games and wishes, as axe's time grows with the page. The visual run's axe scans the whole collection. */
const fewGames = (games: string[], wishes: string[]) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(graphqlFetch({ Games: () => answerWith(games, wishes) }));

describe('accessibility', () => {
  afterEach(() => {
    // A score pad keeps its game, which the next test would open on.
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // The small pages come first, as the first scans run at half the speed.
  it.each(['unsaved', 'saving', 'saved', 'failed', 'full'] as const)(
    'Save for offline item has no axe violations when %s',
    async (state) => {
      const { container } = render(
        <main>
          <span id="rules-download-size">4.6 MB</span>
          <SaveOffline pdf="/rules/7-wonders.pdf" state={state} sized onSave={() => {}} />
        </main>,
      );
      expect(await axe(container, axeOptions)).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  /** The sign-in page; `passkeyHere`, the device known to hold a passkey (client/passkeyHere.ts). */
  function renderSignIn(admin: boolean, entry = '/sign-in', passkeyHere = false) {
    // A passkey an earlier case added is remembered.
    localStorage.clear();
    if (passkeyHere) localStorage.setItem('gameroom:passkey', '1');
    const router = createMemoryRouter(
      [
        {
          element: <App />,
          children: [
            {
              path: '/sign-in',
              element: (
                <AuthContext.Provider value={{ admin, loaded: true, refresh: async () => {} }}>
                  <SignInPage />
                </AuthContext.Provider>
              ),
            },
          ],
        },
      ],
      { initialEntries: [entry] },
    );
    return render(<RouterProvider router={router} />);
  }

  it.each([
    [
      'signed out, with an error from Google',
      async () => {
        authClient.signedInEmail.mockResolvedValue(null);
        const page = renderSignIn(false, '/sign-in?error=access_denied');
        await screen.findByRole('button', { name: 'Sign in with Google' });
        await screen.findByRole('alert');
        return page;
      },
    ],
    [
      'signed in with another Google account',
      async () => {
        authClient.signedInEmail.mockResolvedValue('sam.rivera@gmail.com');
        const page = renderSignIn(false);
        await screen.findByText(/You're signed in as sam\.rivera@gmail\.com/);
        return page;
      },
    ],
    [
      'signed in as the owner',
      async () => {
        const page = renderSignIn(true);
        await screen.findByRole('button', { name: 'Add a passkey on this device' });
        return page;
      },
    ],
    [
      'signed in as the owner, with a passkey just added',
      async () => {
        authClient.addPasskey.mockResolvedValue({ ok: true });
        const page = renderSignIn(true);
        fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
        await screen.findByText('Passkey added. Next time, sign in with Face ID.');
        return page;
      },
    ],
    [
      'signed in as the owner, the device refusing a second passkey',
      async () => {
        authClient.addPasskey.mockResolvedValue({ ok: false, code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' });
        const page = renderSignIn(true);
        fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
        await screen.findByText('This device already has a passkey. Next time, sign in with Face ID.');
        return page;
      },
    ],
    [
      'signed in as the owner on a device that has a passkey',
      async () => {
        const page = renderSignIn(true, '/sign-in', true);
        await screen.findByText('This device has a passkey. Next time, sign in with Face ID.');
        return page;
      },
    ],
    [
      'signed in as the owner on a session too old to add a passkey',
      async () => {
        authClient.addPasskey.mockResolvedValue({ ok: false, code: 'SESSION_NOT_FRESH' });
        const page = renderSignIn(true);
        fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
        await screen.findByRole('button', { name: 'Sign in with Google' });
        return page;
      },
    ],
  ])(
    'owner sign-in page (%s) has no axe violations',
    async (_state, open) => {
      const { container } = await open();
      const results = await axe(container, axeOptions);
      expect(results).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  it.each(
    ['/score/dominion', '/score/ticket-to-ride?map=europe'].flatMap((path) =>
      (['as it opens', 'with its keys open', 'with a result'] as const).flatMap((state) =>
        LARGE_RULES.map(([part, rules]) => [path, state, part, rules] as const),
      ),
    ),
  )(
    '%s has no axe violations %s (rules, part %i)',
    async (path, state, _part, rules) => {
      localStorage.setItem('gameroom:score:dominion:deal', '["Gardens"]');
      const router = createMemoryRouter([{ path: '/score/:slug/:part?', element: <ScoreCalculatorPage /> }], {
        initialEntries: [path],
      });
      const { container } = render(<RouterProvider router={router} />);
      if (state !== 'as it opens') {
        startPad();
        fill(path.includes('ticket-to-ride') ? 'Destination tickets' : 'Estates', '9');
      }
      if (state === 'with a result') showResults();
      expect(await axe(container, only(rules))).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  it.each(
    ['uno', 'card-deck/hearts', 'card-deck/golf', 'card-deck/spades', 'card-deck/euchre'].flatMap((pad) => [
      [pad, 'at the setup'],
      [pad, 'once started'],
    ]),
  )(
    'the %s score pad has no axe violations %s',
    async (pad, state) => {
      const router = createMemoryRouter([{ path: '/score/:slug/:part?', element: <ScoreCalculatorPage /> }], {
        initialEntries: [`/score/${pad}`],
      });
      const { container } = render(
        <CollectionFixture>
          <RouterProvider router={router} />
        </CollectionFixture>,
      );
      if (state === 'once started') startPad();
      expect(await axe(container, axeOptions)).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  it.each(RULES)(
    'rules page with the version pager has no axe violations (rules, part %i)',
    async (_part, rules) => {
      const router = createMemoryRouter(
        [{ element: <App />, children: [{ path: '/rules/:slug/:part?', element: <RulesPage /> }] }],
        { initialEntries: ['/rules/catan'] },
      );
      const { container } = render(<RouterProvider router={router} />);
      expect(await screen.findByLabelText('Versions', { selector: '[role="group"]' })).toBeInTheDocument();
      const results = await axe(container, only(rules));
      expect(results).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  it(
    'rules page of a game that plays box after box has no axe violations',
    async () => {
      const router = createMemoryRouter(
        [{ element: <App />, children: [{ path: '/rules/:slug/:part?', element: <RulesPage /> }] }],
        { initialEntries: ['/rules/hogwarts-battle/game-4'] },
      );
      const { container } = render(<RouterProvider router={router} />);
      expect(await screen.findByRole('heading', { level: 1, name: 'Hogwarts Battle' })).toBeInTheDocument();
      const results = await axe(container, axeOptions);
      expect(results).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  it.each(RULES)(
    'home page with a card paged to a game inside it has no axe violations (rules, part %i)',
    async (_, rules) => {
      // one game with games inside it: the card under test
      vi.stubGlobal('fetch', graphqlFetch({ Games: () => answerWith(['hogwarts-battle']) }));
      const router = createMemoryRouter([{ element: <App />, children: [{ path: '/', element: <HomePage /> }] }], {
        initialEntries: ['/?v=grid'],
      });
      const { container } = render(<RouterProvider router={router} />);
      const [next] = await screen.findAllByLabelText(/^Next: /);
      fireEvent.click(next!);
      const results = await axe(container, only(rules));
      expect(results).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );

  it.each(RULES)(
    'list row with its pop-up turned to an add-on has no axe violations (rules, part %i)',
    async (_, rules) => {
      // The list alone: the page round it is the home page's own test.
      render(
        <MemoryRouter>
          <GamesFixture games={SHELF.filter((game) => game.slug === 'catan')}>
            <FilterProvider>
              <ListView />
            </FilterProvider>
          </GamesFixture>
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByLabelText('More about Catan'));
      const popup = screen.getByLabelText('About Catan', { selector: '[role="dialog"]' });
      fireEvent.click(
        within(popup).getByLabelText('Versions', { selector: '[role="group"]' }).querySelectorAll('button')[1]!,
      );
      expect(within(popup).getByRole('heading', { level: 2, name: /^Catan: Cities & Knights/ })).toBeInTheDocument();
      // The pop-up is portalled onto the body, outside the render container.
      // The page there has no shell with landmarks, so "region" would flag everything.
      const results = await axe(document.body, only(rules.filter((rule) => rule !== 'region')));
      expect(results).toHaveNoViolations();
    },
    TIMEOUT_MS,
  );
});

// Each list alone: under coverage they are slow. afterEach removes
// the stub even on timeout.
describe('accessibility on a phone', () => {
  beforeEach(() => {
    stubMatchMedia(true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const renderHome = (url: string) => {
    const router = createMemoryRouter([{ element: <App />, children: [{ path: '/', element: <HomePage /> }] }], {
      initialEntries: [url],
    });
    return render(<RouterProvider router={router} />);
  };

  it.each(LARGE_RULES)(
    'the collection, with the bar and a line open, has no axe violations (rules, part %i)',
    async (_, rules) => {
      // One with games inside it and one without.
      fewGames(['catan', 'uno'], ['nemesis']);
      const { container } = renderHome('/');
      await collectionIn();
      fireEvent.click(screen.getByLabelText('More about Catan'));
      expect(await axe(container, only(rules))).toHaveNoViolations();
    },
    OWNER_TIMEOUT_MS,
  );

  it.each(LARGE_RULES)(
    'the wishlist, with the bar and a line open, has no axe violations (rules, part %i)',
    async (_, rules) => {
      // One of the two has awards.
      fewGames(['uno'], [WISHLIST[0]!.id, 'nemesis']);
      const { container } = renderHome('/?c=want');
      fireEvent.click(await screen.findByLabelText(`More about ${WISHLIST[0].name}`));
      expect(await axe(container, only(rules))).toHaveNoViolations();
    },
    OWNER_TIMEOUT_MS,
  );
});
