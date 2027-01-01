// RulesPage's reader (split from RulesPage.test.tsx).
import { openSetup } from './helpers/ruleHelper';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, within, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, type Location } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { FROM_LIST } from '../utils/fromList';
import { renderRouted } from './routed';
import type { ReactElement } from 'react';
import type { InitialEntry } from 'react-router';
import { PROBE_MS } from '../pdfjs/saved';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { TABBED } from './helpers/tabbed';
import { press } from './helpers/buttons';
import { waitForHook } from './helpers/waitForHook';
import { captureMessage } from '../client/sentry';

/** The Download PDF link's name: its words, then its size once known. */
const DOWNLOAD = /^Download PDF( \d+(\.\d)? [KM]B)?$/;

/** The state the router's current history entry carries. */
const entryState = (router: { state: { location: Location<unknown> } }): unknown => router.state.location.state;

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
      jump?: {
        page: number;
        key: string;
        place?: string;
        quote?: string;
        endPage?: number;
        more?: { quote: string }[];
      };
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
          data-more={jump?.more?.map((m) => m.quote).join('|') || undefined}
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

/** renderRouted with Catan's strip of tabs (TABBED). */
function renderTabbed(element: ReactElement, entries?: InitialEntry[], path?: string) {
  return renderRouted(<CollectionFixture collection={TABBED}>{element}</CollectionFixture>, entries, path);
}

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

/** One chunk of the assistant's answer as the API streams it: a server-sent `next` event. */
const sse = (text: string) => `event: next\ndata: ${JSON.stringify({ data: { askRules: text } })}\n\n`;

describe("RulesPage's reader", () => {
  // The page reads no media query: a desktop, a phone and a touch tablet
  // all get the reader. `desktop` makes every query answer as a desktop would.
  const desktop = () => stubMatchMedia(false);
  const headWith = (headers: Record<string, string>, ok = true) =>
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok, headers: new Headers(headers) } as Response);

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // The first render in a file compiles the code it draws, which no one test should be timed with.
  beforeAll(async () => {
    headWith({});
    renderAt('/rules/7-wonders');
    await screen.findByRole('region', { name: '7 Wonders rules' });
    cleanup();
    vi.restoreAllMocks();
  });

  it('draws the rulebook in the page, under a download link with its size from the build', async () => {
    const fetchSpy = headWith({ 'content-length': '16445120' });
    renderAt('/rules/7-wonders');

    // Named with its size, there from the first paint, whatever the HEAD later says.
    const download = screen.getByRole('link', { name: /^Download PDF 4\.6 MB$/ });
    expect(download).toHaveAttribute('href', '/rules/7-wonders.pdf');
    expect(download).toHaveAttribute('download');
    // The region stands in first, while the reader loads.
    await vi.waitFor(() =>
      expect(screen.getByRole('region', { name: '7 Wonders rules' })).toHaveAttribute(
        'data-src',
        '/rules/7-wonders.pdf',
      ),
    );
    const reader = screen.getByRole('region', { name: '7 Wonders rules' });
    // In the reader's toolbar, where a long rulebook won't bury it.
    expect(reader).toContainElement(screen.getByRole('link', { name: /^Download PDF/ }));
    expect(screen.queryByTitle('7 Wonders rules')).not.toBeInTheDocument();
    // The HEAD is still sent, for whether the network answers (outOfReach).
    expect(fetchSpy).toHaveBeenCalledWith('/rules/7-wonders.pdf', expect.objectContaining({ method: 'HEAD' }));
    await act(async () => {});
    expect(download).toHaveAccessibleName('Download PDF 4.6 MB');
  });

  it('ends the setup of a game whose rulebook names no starter with Pick a player to go first, not in its header', () => {
    headWith({});
    renderAt('/rules/truth-or-dare-tower?p=4');
    expect(screen.queryByRole('button', { name: 'Pick a player' })).not.toBeInTheDocument();
    openSetup();
    const pick = screen.getByRole('button', { name: 'Pick a player' });
    expect(pick).toHaveAttribute('aria-expanded', 'false');
    expect(pick.closest('li')).toHaveTextContent('Pick a player to go first.');
    expect(pick.closest('li')?.querySelector('a[aria-label$="page 1"]')).toBeNull();
  });

  it('has no Pick a player where the setup steps already say who starts, or nobody does', () => {
    headWith({});
    for (const slug of ['analyze-me', '7-wonders', 'uno']) {
      renderAt(`/rules/${slug}?p=4`);
      openSetup();
      expect(screen.queryByRole('button', { name: 'Pick a player' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('keeps Pick a player inside the step where the rulebook leaves the choice to the players', () => {
    headWith({});
    renderAt('/rules/taboo?p=4');
    openSetup();
    const picks = screen.getAllByRole('button', { name: 'Pick a player' });
    expect(picks).toHaveLength(1);
    expect(picks[0].closest('li')).toHaveTextContent('Pick a player to decide which team goes first.');
  });

  it('has no Pick a player where the rulebook fixes the first player', () => {
    headWith({});
    renderAt('/rules/azul');
    openSetup();
    expect(screen.queryByRole('button', { name: 'Pick a player' })).not.toBeInTheDocument();
  });

  it('reports a rulebook its reader cannot show, so an outage is noticed', async () => {
    headWith({}, false);
    reader.fails = true;
    renderAt('/rules/azul');
    await vi.waitFor(() =>
      expect(captureMessage).toHaveBeenCalledWith(
        'Rulebook failed to load',
        expect.objectContaining({ extra: { path: '/rules/azul.pdf' } }),
      ),
    );
    reader.fails = false;
  });

  it("cancels the size request and the pieces' pictures when the page goes away", async () => {
    const signals: AbortSignal[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      signals.push(init!.signal!);
      return new Promise(() => {});
    });
    const { unmount } = renderAt('/rules/catan');
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    unmount();
    expect(signals.map((s) => s.aborted)).toEqual([true, true]);
  });

  it('gives each tab its own reader', async () => {
    headWith({});
    renderAt('/rules/catan');
    expect(await screen.findByRole('region', { name: 'Catan rules' })).toHaveAttribute('data-src', '/rules/catan.pdf');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Rulebooks' })).getByRole('link', { name: /Cities & Knights/ }),
    );
    expect(await screen.findByRole('region', { name: /Cities & Knights rules/ })).toHaveAttribute(
      'data-src',
      '/rules/catan.cities-and-knights.pdf',
    );
  });

  it('keeps the page, with its link to the PDF, when the reader fails', async () => {
    headWith({});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderAt('/rules/one-night-werewolf/vampire');
    expect(await screen.findByText(/couldn’t be shown here/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  describe('offline', () => {
    const NOT_SAVED = 'Not saved on this device yet. Open it once with signal.';
    const OFFLINE = "You're offline — the assistant needs a connection.";
    const STILL_WORKS = ' The rulebook still works.';
    const VAMPIRE = '/rules/one-night-werewolf.vampire.pdf';
    /** The service worker in charge, with these rulebooks saved. */
    const savedHere = (...saved: string[]) => {
      controlledBy();
      const match = vi.fn((src: string) => Promise.resolve(saved.includes(src) ? new Response('%PDF') : undefined));
      vi.stubGlobal('caches', { match });
      return match;
    };
    /** Says the browser is online or not, and tells the page, as the browser does. */
    const goOnline = (online: boolean) => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
      act(() => {
        window.dispatchEvent(new Event(online ? 'online' : 'offline'));
      });
    };
    /** The chat's live region by its box, where it says why it can't answer. */
    const chatSays = () =>
      screen.getByPlaceholderText('Ask a question').closest('form')!.previousElementSibling as HTMLElement;
    const tab = (name: RegExp) =>
      within(screen.getByLabelText('Rulebooks', { selector: 'nav' })).getByRole('link', { name });

    afterEach(() => {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      reader.broken = 'vampire';
      vi.useRealTimers();
    });

    it('says a rulebook not saved on this device needs signal, and drops its dead links', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere('/rules/catan.pdf');
      renderAt('/rules/one-night-werewolf/vampire');

      expect(await screen.findByRole('status')).toHaveTextContent(NOT_SAVED);
      expect(screen.getByRole('status')).toHaveClass('notice-info');
      expect(screen.queryByText(/couldn’t be shown here/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: DOWNLOAD })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Open PDF' })).not.toBeInTheDocument();
      expect(screen.queryByText(/To print this rulebook/)).not.toBeInTheDocument();
      // The chat's own notice doesn't send them to it.
      fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
      expect(screen.getByText(OFFLINE, { exact: true })).toBeInTheDocument();
    });

    it('says it only of the tab whose rulebook it is, and sends the chat to one that shows and is saved', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere('/rules/one-night-werewolf.pdf');
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();

      fireEvent.click(within(screen.getByRole('navigation', { name: 'Rulebooks' })).getAllByRole('link')[0]);
      expect(await screen.findByRole('region', { name: /rules$/ })).toHaveAttribute(
        'data-src',
        '/rules/one-night-werewolf.pdf',
      );
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
      await waitForHook(() => expect(chatSays()).toHaveTextContent(OFFLINE + STILL_WORKS));
    });

    it("doesn't send the chat to a rulebook that shows but isn't saved, which can't draw the pages it hasn't fetched", async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      headWith({});
      const match = savedHere();
      renderAt('/rules/catan');
      await screen.findByRole('region', { name: 'Catan rules' });
      fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
      await waitForHook(() => expect(match).toHaveBeenCalledWith('/rules/catan.pdf', expect.anything()));
      await waitForHook(() => expect(chatSays()).toHaveTextContent(new RegExp(`^${OFFLINE}$`)));
    });

    it('asks again as the browser goes offline, saying the notice whole once it knows', async () => {
      headWith({});
      renderAt('/rules/catan');
      await screen.findByLabelText('Catan rules', { selector: 'section' });
      press(document, 'Ask AI');
      await act(async () => {});
      // Saved in the background since it was opened.
      const match = savedHere('/rules/catan.pdf');
      goOnline(false);
      // Not said and then added to: nothing until it is known.
      expect(chatSays()).toBeEmptyDOMElement();
      await waitForHook(() => expect(chatSays()).toHaveTextContent(OFFLINE + STILL_WORKS));
      expect(match).toHaveBeenCalledWith('/rules/catan.pdf', expect.anything());
    });

    it("keeps what the notice says while another tab's rulebook is asked after", async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      headWith({});
      let answer: (saved: boolean) => void = () => {};
      savedHere('/rules/catan.pdf');
      renderAt('/rules/catan');
      await screen.findByRole('region', { name: 'Catan rules' });
      fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
      await waitForHook(() => expect(chatSays()).toHaveTextContent(OFFLINE + STILL_WORKS));

      vi.stubGlobal('caches', {
        match: () =>
          new Promise((resolve) => {
            answer = (saved) => resolve(saved ? new Response('%PDF') : undefined);
          }),
      });
      fireEvent.click(tab(/Cities & Knights/));
      expect(await screen.findByRole('region', { name: /Cities & Knights rules/ })).toBeInTheDocument();
      expect(chatSays()).toHaveTextContent(OFFLINE + STILL_WORKS);
      await act(() => Promise.resolve(answer(false)));
      expect(chatSays()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
    });

    it("forgets a rulebook's failure once another tab is open, so going back gives it a fresh reader", async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere();
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();

      fireEvent.click(within(screen.getByRole('navigation', { name: 'Rulebooks' })).getAllByRole('link')[0]);
      await screen.findByRole('region', { name: /rules$/ });
      // Saved meanwhile (another window read it), so it loads offline now.
      reader.broken = null;
      savedHere(VAMPIRE);
      fireEvent.click(tab(/Vampire/));
      expect(await screen.findByRole('region', { name: /Vampire rules/ })).toHaveAttribute('data-src', VAMPIRE);
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
      await waitForHook(() => expect(chatSays()).toHaveTextContent(OFFLINE + STILL_WORKS));
    });

    it('gives a rulebook that failed offline another go when the network comes back', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: DOWNLOAD })).not.toBeInTheDocument();

      reader.broken = null;
      fetchSpy.mockResolvedValue({ ok: true, headers: new Headers({ 'content-length': '2048' }) } as Response);
      goOnline(true);
      expect(await screen.findByRole('region', { name: /Vampire rules/ })).toHaveAttribute('data-src', VAMPIRE);
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Download PDF 2\.1 MB$/ })).toBeInTheDocument();
    });

    it("judges a failure on the network's return by that attempt's own HEAD, not the last one's", async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      // A dead Wi-Fi, which the browser calls online, then the network back.
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
      fetchSpy.mockResolvedValue({ ok: true, headers: new Headers() } as Response);
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();

      // The network is back, but the reader still can't show it: download
      // note and links.
      goOnline(true);
      expect(await screen.findByText(/couldn’t be shown here/)).toBeInTheDocument();
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();
      // One HEAD for each reader, the second's answering for its own failure too.
      expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === 'HEAD')).toHaveLength(2);
    });

    it('pays no heed to the saved check of a tab left before it answered', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      headWith({});
      controlledBy();
      let late: (saved: boolean) => void = () => {};
      vi.stubGlobal('caches', {
        match: (src: string) =>
          src === '/rules/catan.pdf'
            ? new Promise((resolve) => {
                late = (saved) => resolve(saved ? new Response('%PDF') : undefined);
              })
            : Promise.resolve(undefined),
      });
      renderAt('/rules/catan');
      await screen.findByLabelText('Catan rules', { selector: 'section' });
      press(document, 'Ask AI');
      fireEvent.click(tab(/Cities & Knights/));
      await waitForHook(() => expect(chatSays()).toHaveTextContent(new RegExp(`^${OFFLINE}$`)));
      await act(() => Promise.resolve(late(true)));
      expect(chatSays()).toHaveTextContent(new RegExp(`^${OFFLINE}$`));
    });

    it('says so again if it fails again, and no longer listens once it loads', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
      const heads = () => fetchSpy.mock.calls.filter(([, init]) => init?.method === 'HEAD').length;
      const before = heads();

      // Back, it says, but with nothing coming through.
      goOnline(true);
      expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
      expect(heads()).toBeGreaterThan(before);

      reader.broken = null;
      goOnline(true);
      expect(await screen.findByRole('region', { name: /Vampire rules/ })).toBeInTheDocument();
      const remove = vi.spyOn(window, 'removeEventListener');
      const add = vi.spyOn(window, 'addEventListener');
      goOnline(true);
      expect(screen.getByRole('region', { name: /Vampire rules/ })).toBeInTheDocument();
      expect(add).not.toHaveBeenCalledWith('online', expect.anything());
      expect(remove).not.toHaveBeenCalledWith('online', expect.anything());
    });

    it("says nothing in the reader's place until it knows why it failed, and counts no answer in time as no network", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      // The network neither answers nor fails.
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => {}));
      renderAt('/rules/one-night-werewolf/vampire');
      await vi.waitFor(() =>
        expect(fetchSpy).toHaveBeenCalledWith(VAMPIRE, expect.objectContaining({ method: 'HEAD' })),
      );
      await act(async () => {});
      expect(screen.queryByText(/couldn’t be shown here/)).not.toBeInTheDocument();
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(PROBE_MS);
      });
      expect(screen.getByText(NOT_SAVED)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: DOWNLOAD })).not.toBeInTheDocument();
    });

    it("counts a network that doesn't answer as none, though the browser says it is online, asking it once", async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      renderAt('/rules/one-night-werewolf/vampire');

      expect(await screen.findByRole('status')).toHaveTextContent(NOT_SAVED);
      // The HEAD that asked its size answers for it too.
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(VAMPIRE, expect.objectContaining({ method: 'HEAD' }));
      expect(screen.queryByRole('link', { name: DOWNLOAD })).not.toBeInTheDocument();
    });

    it('keeps the note and the links for a rulebook saved on this device', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      const match = savedHere(VAMPIRE);
      renderAt('/rules/one-night-werewolf/vampire');

      await vi.waitFor(() =>
        expect(match).toHaveBeenCalledWith(VAMPIRE, { cacheName: 'gameroom-rulebooks', ignoreVary: true }),
      );
      await act(async () => {});
      expect(screen.getByText(/couldn’t be shown here/)).toBeInTheDocument();
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();
    });

    it('keeps the note and the links for a rulebook that fails online', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchSpy = headWith({});
      renderAt('/rules/one-night-werewolf/vampire');

      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      await act(async () => {});
      expect(screen.getByText(/couldn’t be shown here/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: DOWNLOAD })).toBeInTheDocument();
      expect(screen.queryByText(NOT_SAVED)).not.toBeInTheDocument();
    });
  });

  /** A HEAD for the PDF's size gets no answer; a question gets `answer`. */
  const answering = (answer: string) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      if (init?.method === 'HEAD') return Promise.resolve({ ok: false, headers: new Headers() } as Response);
      let read = false;
      const value = new TextEncoder().encode(sse(answer));
      return Promise.resolve({
        ok: true,
        body: {
          getReader: () => ({
            read: () => Promise.resolve(read ? { done: true } : ((read = true), { done: false, value })),
          }),
        },
      } as unknown as Response);
    });
  const ask = () => {
    press(document, 'Ask AI');
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Robber?' } });
    press(document, 'Send');
  };

  it('passes the reader the words of every citation of a page in one point', async () => {
    answering('A 7 moves the robber (Catan p. 5). Then you steal a card (Catan p. 5).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/?p=3', { pathname: '/rules/catan', state: FROM_LIST }],
      '/rules/:slug/:part?',
    );
    ask();
    fireEvent.click(await screen.findByRole('link', { name: 'Base game p. 5' }));
    expect(screen.getAllByRole('link', { name: 'Base game p. 5' })).toHaveLength(1);
    expect(entryState(router)).toEqual({
      fromList: true,
      quote: 'A 7 moves the robber',
      more: [{ quote: 'Then you steal a card' }],
    });
    const reader = await screen.findByRole('region', { name: 'Catan rules' });
    expect(reader).toHaveAttribute('data-more', 'Then you steal a card');
  });

  it('opens a citation of another tab at its page in the reader, in place, under the answer', async () => {
    answering('A 7 moves the robber (Catan p. 5), knights (Cities And Knights p. 4), as before (p. 3).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/?p=3', { pathname: '/rules/catan/cities-and-knights', state: FROM_LIST }],
      '/rules/:slug/:part?',
    );
    ask();
    const link = await screen.findByRole('link', { name: 'Base game p. 5' });
    // Taken by the page, not opened as a PDF.
    expect(fireEvent.click(link)).toBe(false);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location).toMatchObject({
      pathname: '/rules/catan',
      search: '?page=5',
      state: { fromList: true },
    });
    // The window stays put for the reader to move, not sent to the top first.
    expect(router.state.preventScrollReset).toBe(true);
    const reader = await screen.findByRole('region', { name: 'Catan rules' });
    expect(reader).toHaveAttribute('data-jump', `5:${router.state.location.key}`);
    expect(reader).toHaveAttribute('data-place', 'Base game');
    // The words the citation closes go to the page in router state, not URL.
    expect(reader).toHaveAttribute('data-quote', 'A 7 moves the robber');
    expect(entryState(router)).toEqual({ fromList: true, quote: 'A 7 moves the robber' });
    // The bubbles alone: the screen reader's copy says the same words.
    const shown = { ignore: '[data-testid="rules-chat-spoken"]' };
    expect(screen.getByText(/A 7 moves the robber/, shown)).toBeInTheDocument();
    expect(screen.getByText('Reading Base game…')).toBeInTheDocument();
    // The answer reads as asked: Cities & Knights' page stays a link; a
    // bare page stays text, not Catan's.
    expect(screen.getByRole('link', { name: 'Cities & Knights p. 4' })).toHaveAttribute(
      'href',
      '/rules/catan.cities-and-knights.pdf#page=4',
    );
    expect(screen.queryByRole('link', { name: /p\. 3/ })).not.toBeInTheDocument();
    expect(screen.getByText(/as before \(p\. 3\)/, shown)).toBeInTheDocument();
    // A tab opened afterwards carries the way back, not the citation's words.
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Rulebooks' })).getByRole('link', { name: /Cities & Knights/ }),
    );
    expect(entryState(router)).toEqual({ fromList: true });
  });

  it('has the reader get the first page an answer cites in another tab ready as the answer lands', async () => {
    answering('Knights first (Cities And Knights p. 4). A 7 moves the robber (Catan p. 5, 6).');
    renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/catan/cities-and-knights'],
      '/rules/:slug/:part?',
    );
    const reader = await screen.findByRole('region', { name: 'Cities & Knights rules' });
    expect(reader).toHaveAttribute('data-warm', '');
    ask();
    await screen.findByRole('link', { name: 'Base game p. 5' });
    // Its own rulebook is open already; the base game's first cited page is wanted.
    await vi.waitFor(() => expect(reader).toHaveAttribute('data-warm', '/rules/catan.pdf:5'));
  });

  it('gets nothing ready for an answer that cites only the rulebook on screen', async () => {
    answering('Knights first (Cities And Knights p. 4).');
    renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/catan/cities-and-knights'],
      '/rules/:slug/:part?',
    );
    ask();
    await screen.findByRole('link', { name: 'Cities & Knights p. 4' });
    await act(async () => {});
    expect(screen.getByRole('region', { name: 'Cities & Knights rules' })).toHaveAttribute('data-warm', '');
  });

  it('gets nothing ready once the reader has failed, when a citation opens the PDF', async () => {
    reader.fails = true;
    try {
      answering('A 7 moves the robber (Catan p. 5).');
      renderTabbed(
        <FilterProvider>
          <RulesPage />
        </FilterProvider>,
        ['/rules/catan/cities-and-knights'],
        '/rules/:slug/:part?',
      );
      ask();
      await screen.findByRole('link', { name: 'Base game p. 5' });
      await act(async () => {});
      expect(screen.getByRole('region', { name: 'Cities & Knights rules' })).toHaveAttribute('data-warm', '');
    } finally {
      reader.fails = false;
    }
  });

  it('marks nothing for a citation with no words of its own before it', async () => {
    answering('Robber (p. 3), (p. 4).');
    renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/azul'],
      '/rules/:slug/:part?',
    );
    ask();
    fireEvent.click(await screen.findByRole('link', { name: 'p. 4, Azul rulebook' }));
    const reader = await screen.findByRole('region', { name: 'Azul rules' });
    expect(reader).toHaveAttribute('data-jump', expect.stringMatching(/^4:/));
    expect(reader).not.toHaveAttribute('data-quote');
  });

  it('jumps the reader on screen to a page of its own rulebook, again on each tap', async () => {
    answering('Roll two dice (p. 3).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/catan'],
      '/rules/:slug/:part?',
    );
    const reader = await screen.findByRole('region', { name: 'Catan rules' });
    expect(reader).not.toHaveAttribute('data-jump');
    ask();
    const link = await screen.findByRole('link', { name: 'p. 3, Base game' });
    fireEvent.click(link);
    expect(router.state.location).toMatchObject({ pathname: '/rules/catan', search: '?page=3' });
    const first = router.state.location.key;
    // The same reader, told to jump.
    expect(screen.getByRole('region', { name: 'Catan rules' })).toBe(reader);
    expect(reader).toHaveAttribute('data-jump', `3:${first}`);
    fireEvent.click(link);
    expect(router.state.location.key).not.toBe(first);
    expect(reader).toHaveAttribute('data-jump', `3:${router.state.location.key}`);
  });

  it('leaves a link that is not a citation to the browser', async () => {
    answering('See [the FAQ](https://example.com/faq).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/catan'],
      '/rules/:slug/:part?',
    );
    ask();
    const link = await screen.findByRole('link', { name: 'the FAQ' });
    expect(fireEvent.click(link)).toBe(true);
    expect(router.state.location.search).toBe('');
  });

  it('opens the reader at the page a link asks for', async () => {
    headWith({});
    renderAt('/rules/catan?page=4');
    const reader = await screen.findByRole('region', { name: 'Catan rules' });
    expect(reader).toHaveAttribute('data-jump', '4:default');
    // A shared link has no answer behind it: nothing to mark.
    expect(reader).not.toHaveAttribute('data-quote');
  });

  it('ignores a page that is no page', async () => {
    headWith({});
    renderAt('/rules/catan?page=0');
    expect(await screen.findByRole('region', { name: 'Catan rules' })).not.toHaveAttribute('data-jump');
  });

  it('names no rulebook for a game with only its own', async () => {
    answering('Draw two (p. 4).');
    renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/azul'],
      '/rules/:slug/:part?',
    );
    ask();
    await screen.findByRole('link', { name: 'p. 4, Azul rulebook' });
    fireEvent.click(screen.getByRole('link', { name: 'p. 4, Azul rulebook' }));
    expect(await screen.findByRole('region', { name: 'Azul rules' })).not.toHaveAttribute('data-place');
  });

  it('leaves citations to open the PDF once the reader has failed', async () => {
    reader.fails = true;
    try {
      answering('A 7 moves the robber (Catan p. 5).');
      const router = renderTabbed(
        <FilterProvider>
          <RulesPage />
        </FilterProvider>,
        ['/rules/catan/cities-and-knights'],
        '/rules/:slug/:part?',
      );
      ask();
      expect(fireEvent.click(await screen.findByRole('link', { name: 'Base game p. 5' }))).toBe(true);
      expect(router.state.location.pathname).toBe('/rules/catan/cities-and-knights');
    } finally {
      reader.fails = false;
    }
  });

  it("leaves citations to open the PDF when the reader itself won't load", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answering('A vampire wakes (Vampire p. 2).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/one-night-werewolf/vampire'],
      '/rules/:slug/:part?',
    );
    await screen.findByText(/couldn’t be shown here/);
    ask();
    const link = await screen.findByRole('link', { name: 'Vampire p. 2' });
    expect(fireEvent.click(link)).toBe(true);
    expect(router.state.location.search).toBe('');
  });

  it("takes citations in the reader again once a rulebook that failed offline loads on the network's return", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    answering('A vampire wakes (Vampire p. 2).');
    try {
      const router = renderTabbed(
        <FilterProvider>
          <RulesPage />
        </FilterProvider>,
        ['/rules/one-night-werewolf/vampire'],
        '/rules/:slug/:part?',
      );
      expect(await screen.findByText('Not saved on this device yet. Open it once with signal.')).toBeInTheDocument();

      reader.broken = null;
      onLine.mockReturnValue(true);
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      const shown = await screen.findByRole('region', { name: /Vampire rules/ });
      ask();
      const link = await screen.findByRole('link', { name: 'Vampire p. 2' });
      expect(fireEvent.click(link)).toBe(false);
      expect(router.state.location).toMatchObject({ pathname: '/rules/one-night-werewolf/vampire', search: '?page=2' });
      expect(screen.getByRole('region', { name: /Vampire rules/ })).toBe(shown);
      expect(shown).toHaveAttribute('data-jump', expect.stringMatching(/^2:/));
    } finally {
      reader.broken = 'vampire';
    }
  });

  it('takes citations in the reader again on another tab once one has failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answering('Everyone wakes in order (p. 3).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/one-night-werewolf/vampire'],
      '/rules/:slug/:part?',
    );
    await screen.findByText(/couldn’t be shown here/);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Rulebooks' })).getAllByRole('link')[0]);
    await screen.findByRole('region', { name: /rules$/ });
    ask();
    const link = await screen.findByRole('link', { name: /p\. 3/ });
    expect(fireEvent.click(link)).toBe(false);
    expect(router.state.location.search).toBe('?page=3');
  });

  it('opens a citation in place on a desktop too, leaving a new tab to a modified click', async () => {
    desktop();
    answering('A 7 moves the robber (Catan p. 5).');
    const router = renderTabbed(
      <FilterProvider>
        <RulesPage />
      </FilterProvider>,
      ['/rules/catan/cities-and-knights'],
      '/rules/:slug/:part?',
    );
    ask();
    const link = await screen.findByRole('link', { name: 'Base game p. 5' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(router.state.location.pathname).toBe('/rules/catan/cities-and-knights');
    expect(fireEvent.click(link)).toBe(false);
    expect(router.state.location).toMatchObject({ pathname: '/rules/catan', search: '?page=5' });
  });

  it('draws the rulebook in the page on a desktop too, under a download link with its size', async () => {
    desktop();
    headWith({ 'content-length': '2048' });
    renderAt('/rules/7-wonders');
    expect(await screen.findByRole('region', { name: '7 Wonders rules' })).toHaveAttribute(
      'data-src',
      '/rules/7-wonders.pdf',
    );
    expect(screen.queryByTitle('7 Wonders rules')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Download PDF 4\.6 MB$/ })).toBeInTheDocument();
    // The browser's own viewer a click away, for its zoom, thumbnails and printing.
    const open = screen.getByRole('link', { name: 'Open PDF' });
    expect(open).toHaveAttribute('href', '/rules/7-wonders.pdf');
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).not.toHaveAttribute('download');
    expect(screen.getByText(/To print this rulebook, use Open PDF/)).toBeInTheDocument();
    // Icons in the reader's toolbar, named by their words.
    expect(within(open).getByText('Open PDF')).toHaveClass('sr-only');
  });
  describe('keeping a rulebook offline', () => {
    /** A controlling service worker, keeping the messages it is posted. */
    function worker() {
      const postMessage = vi.fn<(message: { path: string; save: boolean }, transfer: Transferable[]) => void>();
      controlledBy(postMessage);
      return postMessage;
    }
    /** The service worker's saved rulebooks, as the page's saved check reads them. */
    const savedHere = (...saved: string[]) =>
      vi.stubGlobal('caches', {
        match: vi.fn((src: string) => Promise.resolve(saved.includes(src) ? new Response('%PDF') : undefined)),
      });
    const asks = (post: ReturnType<typeof worker>) =>
      post.mock.calls.map(([m]) => `${m.path} ${m.save ? 'save' : 'ask'}`);

    afterEach(() => {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      delete (navigator as { connection?: unknown }).connection;
      reader.broken = 'vampire';
    });

    it('offers no button for it, only the toolbar’s Download and Open', async () => {
      headWith({});
      savedHere();
      const post = worker();
      renderAt('/rules/7-wonders');
      await screen.findByRole('link', { name: /Download PDF/ });
      await act(async () => {});
      expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Sav(ed|ing)/)).not.toBeInTheDocument();
      // 4.6 MB is too large to keep, so nothing is asked of the worker.
      expect(post).not.toHaveBeenCalled();
    });

    it('has the worker save a small rulebook, unless it is saved already', async () => {
      headWith({});
      savedHere();
      const post = worker();
      renderAt('/rules/azul');
      await vi.waitFor(() => expect(asks(post)).toEqual(['/rules/azul.pdf save']));
    });

    it('asks nothing of a rulebook saved already', async () => {
      headWith({});
      savedHere('/rules/azul.pdf');
      const post = worker();
      renderAt('/rules/azul');
      await screen.findByRole('link', { name: /Download PDF/ });
      await act(async () => {});
      expect(post).not.toHaveBeenCalled();
    });

    it('says a rulebook too big to keep needs signal, and a small one to open it with signal', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      reader.broken = '7-wonders';
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere();
      worker();
      renderAt('/rules/7-wonders');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'This rulebook is too big to keep offline, so it needs signal.',
      );
    });

    it('saves nothing while the browser saves data', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Data saver stops this rulebook being saved, so it needs signal.',
      );
    });
  });
});
