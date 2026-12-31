// RulesPage's pieces (split from RulesPage.test.tsx).
import { openGameEnd, openSetup } from './helpers/ruleHelper';
import { urlOf } from './helpers/urlOf';
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, within, act, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import PageFrame from '../components/PageFrame';
import { FROM_LIST } from '../utils/fromList';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { TABBED } from './helpers/tabbed';
import { press } from './helpers/buttons';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { readCards } from '../data/gameCards';

// pdf.js needs a real browser; PdfReader.test.tsx covers the reader itself.
// This one says it has failed when a test sets `reader.fails`, and throws
// for a rulebook whose path holds `reader.broken`.
const reader = vi.hoisted(
  (): { fails: boolean; broken: string | null; failers: Array<{ src: string; fail: () => void }> } => ({
    fails: false,
    broken: 'vampire',
    // Each reader's way to say it failed, for a test that has one fail late.
    failers: [],
  }),
);
vi.mock('../client/sentry', async (actual) => ({
  ...(await actual<typeof import('../client/sentry')>()),
  captureMessage: vi.fn(),
}));
vi.mock('../components/PdfReader', async () => {
  const { useEffect } = await import('react');
  return {
    default: function PdfReader({
      src,
      title,
      jump,
      warm,
      onFail,
      actions,
      failNote,
      middle,
    }: {
      src: string;
      title: string;
      jump?: { page: number; key: string; place?: string; quote?: string; endPage?: number };
      warm?: readonly { src: string; page: number }[];
      onFail?: (src: string) => void;
      actions?: import('react').ReactNode;
      failNote?: import('react').ReactNode;
      middle?: import('react').ReactNode;
    }) {
      if (reader.broken !== null && src.includes(reader.broken)) throw new Error('reader broke');
      useEffect(() => {
        if (reader.fails) onFail?.(src);
        const failer = { src, fail: () => onFail?.(src) };
        reader.failers.push(failer);
        return () => {
          reader.failers.splice(reader.failers.indexOf(failer), 1);
        };
      }, [onFail, src]);
      return (
        <section
          aria-label={title}
          data-src={src}
          data-jump={jump && `${jump.page}:${jump.key}`}
          data-place={jump?.place}
          data-quote={jump?.quote}
          data-end={jump?.endPage}
          data-warm={warm?.map((w) => `${w.src}:${w.page}`).join(' ')}
        >
          {middle}
          {actions}
          {failNote}
        </section>
      );
    },
  };
});

function renderAt(path: string, over: boolean | { collection: typeof SHELF } = true) {
  const collection = typeof over === 'object' ? over.collection : over ? TABBED : SHELF;
  return render(
    <CollectionFixture collection={collection}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/rules/:slug/:part?"
            element={
              <FilterProvider>
                <RulesPage />
              </FilterProvider>
            }
          />
        </Routes>
      </MemoryRouter>
    </CollectionFixture>,
  );
}

/**
 * A service worker container: announces new controllers; the controller
 * takes `postMessage`.
 */
function controlledBy(postMessage: (message: never, transfer: Transferable[]) => void = () => {}) {
  const container = Object.assign(new EventTarget(), { controller: { postMessage } });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
}

/** A scoring rule, its one source a line of the rulebook. */
const countRule = (id: string, text: string, counts: number[] | null) => ({
  id,
  text,
  counts,
  outcome: null,
  sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
});

describe("RulesPage's pieces", () => {
  const headWith = () =>
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, headers: new Headers() } as Response);
  const heads = (spy: ReturnType<typeof headWith>) =>
    spy.mock.calls.filter(([, init]) => init?.method === 'HEAD').map(([url]) => url);
  const renderWith = (path: string, over: Partial<React.ComponentProps<typeof CollectionFixture>> = {}) =>
    render(
      <CollectionFixture collection={TABBED} {...over}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/rules/:slug/:part?"
              element={
                <FilterProvider>
                  <RulesPage />
                </FilterProvider>
              }
            />
          </Routes>
        </MemoryRouter>
      </CollectionFixture>,
    );

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reader.fails = false;
    reader.broken = 'vampire';
  });

  // The first render in a file compiles the code it draws, which no one test should be timed with.
  beforeAll(() => {
    headWith();
    renderWith('/rules/catan');
    cleanup();
    vi.restoreAllMocks();
  });

  it('asks the network about no PDF for a game it does not have, nor for a tab it does not have', () => {
    const spy = headWith();
    renderWith('/rules/does-not-exist');
    expect(screen.getByText('Game not found')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    cleanup();
    renderWith('/rules/catan/no-such-tab');
    expect(heads(spy)).not.toContain('');
    expect(heads(spy).every((url) => urlOf(url).startsWith('/rules/'))).toBe(true);
  });

  it('leaves no room for a pager in the header of a game that has none', () => {
    headWith();
    const { container } = renderWith('/rules/7-wonders');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('7 Wonders');
    expect(container.querySelector('header .h-9')).toBeNull();
  });

  it('waits behind the rules header while the collection loads, and says so when it never came', () => {
    renderWith('/rules/catan', { collection: [], comingSoon: [], collectionStatus: 'loading' });
    expect(screen.queryByText('Game not found')).not.toBeInTheDocument();
    expect(screen.queryByText(/The rules didn't load/)).not.toBeInTheDocument();
    expect(document.querySelector('header') as HTMLElement).toHaveAttribute('aria-busy', 'true');
  });

  it('says the rules did not load when the collection failed, and tries again on a tap', () => {
    const reload = vi.fn();
    renderWith('/rules/catan', { collection: [], comingSoon: [], collectionStatus: 'failed', reload });
    const note = screen.getByText("The rules didn't load. Check your connection and try again.");
    expect(note.closest('.notice')).toHaveClass('notice-error');
    expect(screen.queryByText('Game not found')).not.toBeInTheDocument();
    expect(document.title).toBe('Rules · The Game Room');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('links to the table timer from a game that has a preset, and only there', () => {
    headWith();
    const timed = SHELF.find((g) => g.slug === 'taboo')!;
    renderWith(`/rules/${timed.slug}`);
    expect(screen.getByRole('link', { name: 'Start the timer' })).toHaveAttribute('href', '/timer/taboo');
    cleanup();
    renderWith('/rules/catan');
    expect(screen.queryByRole('link', { name: 'Start the timer' })).toBeNull();
  });

  it('names the download by its size only where the build knows it', async () => {
    headWith();
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    const unsized = { ...azul, rulesBytes: undefined };
    renderWith('/rules/azul', { collection: SHELF.map((g) => (g.slug === 'azul' ? unsized : g)) });
    await screen.findByRole('region', { name: 'Azul rules' });
    expect(screen.getByRole('link', { name: 'Download PDF' })).toBeInTheDocument();
    cleanup();
    renderWith('/rules/azul');
    await screen.findByRole('region', { name: 'Azul rules' });
    expect(screen.getByRole('link', { name: 'Download PDF 1.5 MB' })).toBeInTheDocument();
  });

  it('passes the reader only a quote that is words', async () => {
    headWith();
    const at = (quote: unknown) =>
      render(
        <CollectionFixture>
          <MemoryRouter initialEntries={[{ pathname: '/rules/catan', search: '?page=3', state: { quote } }]}>
            <Routes>
              <Route
                path="/rules/:slug/:part?"
                element={
                  <FilterProvider>
                    <RulesPage />
                  </FilterProvider>
                }
              />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>,
      );
    at(42);
    expect(await screen.findByRole('region', { name: 'Catan rules' })).not.toHaveAttribute('data-quote');
    cleanup();
    at('');
    expect(await screen.findByRole('region', { name: 'Catan rules' })).not.toHaveAttribute('data-quote');
    cleanup();
    at('roll a 7');
    expect(await screen.findByRole('region', { name: 'Catan rules' })).toHaveAttribute('data-quote', 'roll a 7');
  });

  it('passes the reader a second page only when it is the one after the jump’s', async () => {
    headWith();
    for (const [endPage, passed] of [
      [4, '4'],
      [5, null],
      [2, null],
      [3, null],
    ] as const) {
      render(
        <CollectionFixture>
          <MemoryRouter initialEntries={[{ pathname: '/rules/catan', search: '?page=3', state: { endPage } }]}>
            <Routes>
              <Route
                path="/rules/:slug/:part?"
                element={
                  <FilterProvider>
                    <RulesPage />
                  </FilterProvider>
                }
              />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>,
      );
      const shown = await screen.findByRole('region', { name: 'Catan rules' });
      expect(shown.getAttribute('data-end'), `endPage ${endPage}`).toBe(passed);
      cleanup();
    }
  });

  it('keeps its reader through the network coming back when nothing had failed', async () => {
    headWith();
    renderWith('/rules/catan');
    const shown = await screen.findByRole('region', { name: 'Catan rules' });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByRole('region', { name: 'Catan rules' })).toBe(shown);
  });

  it('stops listening for the network once the failed rulebook loads, and asks about the PDF afresh as it retries', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = headWith();
    reader.broken = 'catan';
    const remove = vi.spyOn(window, 'removeEventListener');
    renderWith('/rules/catan');
    await screen.findByText(/couldn’t be shown here/);
    const before = heads(spy).length;
    reader.broken = null;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await screen.findByRole('region', { name: 'Catan rules' });
    // The retry's own HEAD was sent as it began, whether or not the reader failed again.
    expect(heads(spy).length).toBeGreaterThan(before);
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function));
  });

  it('judges a late failure of a tab left behind by its own HEAD, not the open tab’s', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = headWith();
    renderWith('/rules/catan');
    await screen.findByRole('region', { name: 'Catan rules' });
    const catan = reader.failers.find((f) => f.src === '/rules/catan.pdf')!;
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Rulebooks' })).getByRole('link', { name: /Cities & Knights/ }),
    );
    await screen.findByRole('region', { name: /Cities & Knights rules/ });
    const asked = heads(spy).filter((url) => url === '/rules/catan.pdf').length;
    await act(() => Promise.resolve(catan.fail()));
    expect(heads(spy).filter((url) => url === '/rules/catan.pdf').length).toBeGreaterThan(asked);
  });

  it.each([
    ['a network that answers', true, /couldn’t be shown here/],
    ['one that does not', false, /too big to keep offline/],
  ])(
    'judges a late failure of an earlier reader of the same rulebook by a HEAD of its own, on %s',
    async (_name, answers, note) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      reader.broken = null;
      // HEADs: the first reader's, the retry's (both answered), then the late failure's own.
      let sent = 0;
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
        sent += 1;
        if (sent > 2 && !answers) return Promise.reject(new TypeError('Failed to fetch'));
        return Promise.resolve({ ok: true, headers: new Headers() } as Response);
      });
      renderWith('/rules/catan');
      await screen.findByRole('region', { name: 'Catan rules' });
      const first = reader.failers.find((f) => f.src === '/rules/catan.pdf')!;
      await act(() => Promise.resolve(first.fail()));
      await screen.findByText(/couldn’t be shown here/);
      // The network returns: another reader, with a HEAD of its own.
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      await screen.findByRole('region', { name: 'Catan rules' });
      expect(heads(spy)).toHaveLength(2);

      await act(() => Promise.resolve(first.fail()));
      await screen.findByText(note);
      expect(heads(spy)).toHaveLength(3);
    },
  );

  it('lets a failure be judged only by its own answer, not by an earlier one that comes in late', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reader.broken = null;
    headWith();
    controlledBy();
    // The first question of the saved copy waits; the second is answered at once.
    let release: () => void = () => {};
    let armed = false;
    vi.stubGlobal('caches', {
      match: async () => {
        if (armed) {
          armed = false;
          await new Promise<void>((resolve) => (release = resolve));
        }
        return undefined;
      },
    });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    try {
      renderWith('/rules/catan');
      await screen.findByRole('region', { name: 'Catan rules' });
      const fail = reader.failers.find((f) => f.src === '/rules/catan.pdf')!;
      armed = true;
      await act(() => Promise.resolve(fail.fail()));
      await act(() => Promise.resolve(fail.fail()));
      await screen.findByText(/couldn’t be shown here/);
      // The browser goes offline, then the first answer comes in: it is not this failure's.
      online.mockReturnValue(false);
      await act(() => Promise.resolve(release()));
      expect(screen.getByText(/couldn’t be shown here/)).toBeInTheDocument();
      expect(screen.queryByText(/Not saved on this device yet/)).not.toBeInTheDocument();
    } finally {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    }
  });

  it('says no more of a failure than it knows, once the tab is left for one that is not there', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    headWith();
    reader.broken = 'catan';
    const router = createMemoryRouter(
      [
        {
          path: '/rules/:slug/:part?',
          element: (
            <FilterProvider>
              <RulesPage />
            </FilterProvider>
          ),
        },
      ],
      { initialEntries: ['/rules/catan'] },
    );
    render(
      <CollectionFixture>
        <RouterProvider router={router} />
      </CollectionFixture>,
    );
    await screen.findByText(/couldn’t be shown here/);
    await act(async () => {
      await router.navigate('/rules/catan/no-such-tab');
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/rules/catan'));
  });

  it('keeps the last saved answer while the tab and the network change together', async () => {
    const OFFLINE = "You're offline — the assistant needs a connection.";
    headWith();
    const container = Object.assign(new EventTarget(), { controller: { postMessage: () => {} } });
    Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
    let answer: (saved: boolean) => void = () => {};
    vi.stubGlobal('caches', {
      match: (src: string) =>
        src === '/rules/catan.pdf'
          ? Promise.resolve(undefined)
          : new Promise((resolve) => {
              answer = (saved) => resolve(saved ? new Response('%PDF') : undefined);
            }),
    });
    renderWith('/rules/catan');
    await screen.findByRole('region', { name: 'Catan rules' });
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
    await act(async () => {});
    const says = () =>
      screen.getByPlaceholderText('Ask a question').closest('form')!.previousElementSibling as HTMLElement;
    // Both change in one step: this tab's rulebook is asked after, and the browser goes offline.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      fireEvent.click(
        within(screen.getByRole('navigation', { name: 'Rulebooks' })).getByRole('link', { name: /Cities & Knights/ }),
      );
      window.dispatchEvent(new Event('offline'));
    });
    await screen.findByRole('region', { name: /Cities & Knights rules/ });
    // The last answer (Catan is not saved) stands until the new one comes.
    expect(says()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
    await act(() => Promise.resolve(answer(false)));
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  });

  describe("the Card Deck's players pop-up", () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());
    const games = () => screen.getAllByRole('link').map((l) => l.textContent);
    const pop = () => screen.getByLabelText('How many are playing?', { selector: '[role="dialog"]' });
    const saved = (key: string) => JSON.parse(localStorage.getItem(`gameroom:players:${key}`) ?? 'null') as unknown;
    const pick = (n: number) => {
      press(pop(), String(n));
    };

    it('lists every game and asks no count of its own: each game asks when it opens', () => {
      renderAt('/rules/card-deck');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Change:/ })).not.toBeInTheDocument();
      expect(games()).toHaveLength(12);
      expect(saved('card-deck')).toBeNull();
    });

    it('asks nothing of a game that seats one count only, and sets up for it', () => {
      renderAt('/rules/card-deck/euchre');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Change:/ })).not.toBeInTheDocument();
      expect(saved('card-deck.euchre')).toBeNull();
    });

    it('lets each game keep its own count', () => {
      localStorage.setItem('gameroom:players:card-deck.hearts', JSON.stringify({ players: 3, part: null }));
      renderAt('/rules/card-deck/hearts');
      // The count is the first row of Setup, not a line under the title.
      expect(screen.queryByRole('group', { name: 'Players' })).not.toBeInTheDocument();
      openSetup();
      expect(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(saved('card-deck.euchre')).toBeNull();
    });

    it('asks a game for its count in a pop-up of the counts it seats, and sets up for the one chosen', () => {
      renderAt('/rules/card-deck/hearts');
      expect(
        within(pop())
          .getAllByRole('button', { name: /^\d$/ })
          .map((b) => b.textContent),
      ).toEqual(['3', '4', '5']);
      pick(5);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(saved('card-deck.hearts')).toEqual({ players: 5, part: null });
      expect(saved('card-deck')).toBeNull();
      openSetup();
      expect(screen.getByRole('region', { name: 'Setup for Card Deck' })).toBeInTheDocument();
    });

    it.each([
      ['analyze-me', 'tap-area: Jess 2026-12-25 kept the player buttons in one row'],
      ['uno', null],
    ])('marks only %s’s approved row of player buttons for the layout lint', (slug, mark) => {
      const rule = (id: string, counts: number[]) => countRule(id, `${id} score.`, counts);
      render(
        <CollectionFixture
          collection={SHELF}
          cards={readCards([
            { gameId: slug, kind: 'scoring', body: JSON.stringify({ rules: [rule('Three', [3]), rule('Four', [4])] }) },
          ])}
        >
          <MemoryRouter initialEntries={[`/rules/${slug}`]}>
            <Routes>
              <Route
                path="/rules/:slug"
                element={
                  <FilterProvider>
                    <RulesPage />
                  </FilterProvider>
                }
              />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>,
      );
      openGameEnd();
      const buttons = within(screen.getByRole('group', { name: 'Players' })).getAllByRole('button');
      expect(buttons.map((b) => b.getAttribute('data-lint-ok'))).toEqual(buttons.map(() => mark));
    });

    it('sets the table’s count from Game end too', () => {
      localStorage.setItem('gameroom:players:card-deck.hearts', JSON.stringify({ players: 3, part: null }));
      const rule = (id: string, counts: number[]) => countRule(id, `${id} score.`, counts);
      render(
        <CollectionFixture
          collection={SHELF}
          cards={readCards([
            {
              gameId: 'card-deck.hearts',
              kind: 'scoring',
              body: JSON.stringify({ rules: [rule('Three', [3]), rule('Four', [4, 5]), rule('Six', [6])] }),
            },
          ])}
        >
          <MemoryRouter initialEntries={['/rules/card-deck/hearts']}>
            <Routes>
              <Route
                path="/rules/:slug/:part?"
                element={
                  <FilterProvider>
                    <RulesPage />
                  </FilterProvider>
                }
              />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>,
      );
      openGameEnd();
      expect(screen.getByText('Three score.')).toBeInTheDocument();
      // Hearts seats 3 to 5, so a rule for 6 offers no chip for it.
      expect(within(screen.getByRole('group', { name: 'Players' })).queryByRole('button', { name: '6' })).toBeNull();
      fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '4' }));
      expect(saved('card-deck.hearts')).toEqual({ players: 4, part: null });
      expect(screen.getByText('Four score.')).toBeInTheDocument();
      expect(screen.queryByText('Three score.')).toBeNull();
    });

    it('hands focus to the Rule Helper button when the pop-up closes, as nothing opened it', () => {
      renderAt('/rules/card-deck/hearts');
      expect(screen.getByRole('button', { name: 'Rule Helper' })).not.toHaveFocus();
      pick(4);
      expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveFocus();
    });

    it("goes back from a deck game to the deck, and keeps the deck's own Back on the list", () => {
      localStorage.setItem('gameroom:players:card-deck.euchre', JSON.stringify({ players: 4, part: null }));
      render(
        <CollectionFixture collection={SHELF}>
          <MemoryRouter initialEntries={[{ pathname: '/rules/card-deck/euchre', state: FROM_LIST }]}>
            <Routes>
              <Route
                path="/rules/:slug/:part?"
                element={
                  <PageFrame fallback={null}>
                    <FilterProvider>
                      <RulesPage />
                    </FilterProvider>
                  </PageFrame>
                }
              />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>,
      );
      expect(screen.getByRole('link', { name: '← Card Deck' })).toHaveAttribute('href', '/rules/card-deck');
      fireEvent.click(screen.getByRole('link', { name: '← Card Deck' }));
      expect(screen.getByRole('link', { name: /^← The Game Room$/ })).toBeInTheDocument();
    });
  });
});
