import { openGameEnd, openHowToPlay, openSetup } from './helpers/ruleHelper';
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, within, act, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, type Location } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import PageFrame from '../components/PageFrame';
import { FROM_LIST } from '../utils/fromList';
import { renderRouted } from './routed';
import type { ReactElement } from 'react';
import type { InitialEntry } from 'react-router';
import { PROBE_MS, type SaveState } from '../pdfjs/saved';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { COLLECTION } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { TABBED } from './helpers/tabbed';
import { buttonIn, buttonsIn, press } from './helpers/buttons';
import { waitForHook } from './helpers/waitForHook';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { readCards } from '../data/gameCards';
import { captureMessage } from '../client/sentry';
import { operations, stubGraphql } from './helpers/graphqlFetch';

/** The Download PDF link's name: its words, then its size once known. */
const DOWNLOAD = /^Download PDF( \d+(\.\d)? [KM]B)?$/;

/** The state the router's current history entry carries. */
const entryState = (router: { state: { location: Location<unknown> } }): unknown => router.state.location.state;

// pdf.js needs a real browser; PdfReader.test.tsx covers the reader itself.
// This one says it has failed when a test sets `reader.fails`, and throws
// for a rulebook whose path holds `reader.broken`.
const reader = vi.hoisted(() => ({
  fails: false,
  broken: 'vampire' as string | null,
  // Each reader's way to say it failed, for a test that has one fail late.
  failers: [] as Array<{ src: string; fail: () => void }>,
}));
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
    }: {
      src: string;
      title: string;
      jump?: { page: number; key: string; place?: string; quote?: string; endPage?: number };
      warm?: readonly { src: string; page: number }[];
      onFail?: (src: string) => void;
      actions?: import('react').ReactNode;
      failNote?: import('react').ReactNode;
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

/** The question a fetch mock was sent: the POST's variables, since the PDF's size is asked (HEAD) first. */
function body(fetchMock: { mock: { calls: unknown[][] } }) {
  const post = (fetchMock.mock.calls as [string, RequestInit][]).find(([, init]) => init?.method === 'POST')!;
  return (JSON.parse(post[1].body as string) as { variables: { slug: string; message: string; parts?: string[] } })
    .variables;
}

/** One chunk of the assistant's answer as the API streams it: a server-sent `next` event. */
const sse = (text: string) => `event: next\ndata: ${JSON.stringify({ data: { askRules: text } })}\n\n`;

describe('RulesPage', () => {
  it('shows a not-found message when the slug matches no game', () => {
    // Guards `if (!game)` and SHELF.find: only unknown slugs show not-found.
    renderAt('/rules/does-not-exist');
    expect(screen.getByText('Game not found')).toBeInTheDocument();
  });

  it('gives a game on its way without a rulebook its own page saying so, rather than redirecting', () => {
    const game = COLLECTION.find((g) => !g.rules && g.arriving !== undefined)!;
    renderAt(`/rules/${game.slug}`);
    expect(screen.getByRole('heading', { name: game.name })).toBeInTheDocument();
    expect(screen.getByText(`No rulebook for ${game.name} yet. It will be here once we do.`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(`^${game.name}: arriving`) })).toBeNull();
  });

  it('renders the game for a known slug and no Word Checker button for non-word games', () => {
    // Kills the inverse not-found branch and the Word Checker's `bananagrams`
    // guard (7 Wonders shows none).
    renderAt('/rules/7-wonders');
    expect(screen.getByRole('heading', { name: '7 Wonders' })).toBeInTheDocument();
    expect(screen.queryByText('Game not found')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Word Checker' })).not.toBeInTheDocument();
  });

  it('links to the score calculator from a game that has one', () => {
    renderAt('/rules/7-wonders');
    expect(screen.queryByRole('link', { name: 'Score' })).toBeNull();
    openGameEnd();
    expect(screen.getByRole('link', { name: 'Score' })).toHaveAttribute('href', '/score/7-wonders');
  });

  it('has no Game end tab, where the link would be, on a game that has no score calculator', () => {
    renderAt('/rules/codenames');
    fireEvent.click(screen.getByText('Rule Helper', { selector: 'button' }));
    expect(screen.queryByRole('button', { name: 'Game end' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Score' })).toBeNull();
  });

  it('puts the Rule Helper last in the header, the odd count leaving the Rule Helper a row to itself', () => {
    renderAt('/rules/7-wonders');
    const box = screen.getByRole('button', { name: 'Rule Helper' }).parentElement!;
    const names = Array.from(box.children).map((el) => el.textContent!.trim());
    expect(names.at(-1)).toBe('Rule Helper');
    expect(box.classList.contains('*:last:col-span-2')).toBe(box.children.length > 2 && box.children.length % 2 === 1);
    expect(box).toHaveClass(box.children.length > 2 ? 'grid' : 'flex');
  });

  it('puts the tutorial under the Rule Helper tabs for a game with no How to play card, and not in the header', () => {
    renderAt('/rules/7-wonders');
    const header = screen.getByRole('button', { name: 'Rule Helper' }).parentElement!;
    expect(within(header).queryByRole('link', { name: 'Tutorial' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(
      within(screen.getByRole('region', { name: 'Rule Helper' })).getByRole('link', { name: 'Tutorial' }),
    ).toBeInTheDocument();
  });

  it.each([
    ["a deck's game, to its own pad", '/rules/card-deck/hearts', '/score/card-deck/hearts'],
    ["another rulebook, to the game's pad", '/rules/dominion/intrigue', '/score/dominion'],
    ["another map, to the game's pad on it", '/rules/ticket-to-ride/europe', '/score/ticket-to-ride?map=europe'],
  ])('links %s', (_what, at, pad) => {
    renderAt(at);
    openGameEnd();
    expect(screen.getByRole('link', { name: 'Score' })).toHaveAttribute('href', pad);
  });

  it("links no pad from a deck's game that has none", () => {
    renderAt('/rules/card-deck/spoons');
    expect(screen.queryByRole('link', { name: 'Score' })).toBeNull();
  });

  it('offers starter questions shaped by the tab on screen', () => {
    renderAt('/rules/catan/5-6-player-extension');
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
    expect(screen.getByRole('button', { name: 'What does 5–6 Player Extension change?' })).toBeInTheDocument();
  });

  it('toggles the Word Checker panel on and off for bananagrams', () => {
    // Kills the bananagrams-only render of the toggle button, the toggle event
    // handler, and the `wordCheckerOpen && <WordChecker />` conditional render.
    renderAt('/rules/bananagrams');
    expect(screen.queryByPlaceholderText('Enter a word...')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Word Checker' }));
    expect(screen.getByRole('region', { name: 'Word Checker' })).toContainElement(
      screen.getByPlaceholderText('Enter a word...'),
    );
    expect(screen.getByRole('button', { name: 'Close Word Checker' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close Word Checker' }));
    expect(screen.queryByPlaceholderText('Enter a word...')).not.toBeInTheDocument();
  });

  describe('house rules', () => {
    const NAMES = [
      'Altered villain setup',
      'Split by cost',
      'Stack duplicates',
      'Clear the market',
      'Dismiss for half',
      'Detention amnesty',
      'Epic mode',
    ];
    const row = () => screen.getByRole('button', { name: /^House rules/ });
    const rules = () => within(screen.getByRole('region', { name: 'House rules' })).getAllByRole('listitem');
    const names = () => rules().map((li) => li.querySelector('b')!.textContent);

    it('are all of How to play where the rulebook has no card, so they start open', () => {
      renderAt('/rules/hogwarts-battle');
      openHowToPlay();
      expect(row()).toHaveAttribute('aria-expanded', 'true');
      expect(row()).toHaveTextContent('House rules7');
      // The Monster Box's rule says so after its name, not at the start of its words.
      expect(names()).toEqual(NAMES.map((n) => (n === 'Detention amnesty' ? `${n} (Monster Box):` : `${n}:`)));
      expect(rules()[5]).toHaveTextContent(/^Detention amnesty \(Monster Box\): [A-Z]/);
      expect(screen.getByText(/pay half its cost in Influence, rounded up/)).toBeInTheDocument();
      fireEvent.click(row());
      expect(row()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(/pay half its cost/)).toBeNull();
    });

    it("keeps them on an add-on's tabs, which are played on top of the game", () => {
      renderAt('/rules/hogwarts-battle/monster-box-2');
      openHowToPlay();
      expect(names()).toContain('Altered villain setup:');
    });

    it('shows nothing for a game without any', () => {
      renderAt('/rules/7-wonders');
      expect(screen.queryByText('House rules')).not.toBeInTheDocument();
    });
  });

  describe('a game on box after box', () => {
    it('asks which game in its setup, switching the rulebook', async () => {
      renderAt('/rules/hogwarts-battle');
      openSetup();
      const games = buttonsIn(
        screen.getByLabelText('Which game are you playing?', { selector: '[role="group"]' }),
        /./,
      );
      expect(games).toHaveLength(7);
      // The tabs give way to the question while the setup is open.
      expect(screen.queryByLabelText('Rulebooks', { selector: 'nav' })).not.toBeInTheDocument();
      fireEvent.click(games[3]!);
      expect(await screen.findByLabelText(/ rules$/, { selector: 'section' })).toHaveAttribute(
        'data-src',
        '/rules/hogwarts-battle.game-4.pdf',
      );
    });

    it('turns to the Monster Box with the header pager', async () => {
      renderAt('/rules/hogwarts-battle');
      openSetup();
      fireEvent.click(buttonsIn(screen.getByLabelText('Versions', { selector: '[role="group"]' }), /./)[1]!);
      expect(screen.getByLabelText('Which box are you playing?', { selector: '[role="group"]' })).toHaveAttribute(
        'role',
        'group',
      );
      await act(async () => {});
    });
  });

  describe("a game's versions", () => {
    const viewer = () => screen.findByLabelText(/ rules$/, { selector: 'section' });
    const versions = () => screen.getByLabelText('Versions', { selector: '[role="group"]' });
    const dot = (name: string) => buttonIn(versions(), name);

    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    it('pages between the base game and its add-ons with dots, not tabs or a pop-up', async () => {
      renderAt('/rules/catan', false);
      expect(screen.queryByRole('navigation', { name: 'Rulebooks' })).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(within(versions()).getAllByRole('button')).toHaveLength(3);
      expect(dot('Base game')).toHaveAttribute('aria-current', 'true');
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.pdf');
    });

    it('switches the title, the rulebook, the tutorial and the setup to Cities & Knights, and back', async () => {
      renderAt('/rules/catan', false);
      fireEvent.click(dot('Cities & Knights'));
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.cities-and-knights.pdf');
      expect(screen.getByRole('heading', { level: 1, name: 'Cities & Knights' })).toBeInTheDocument();
      expect(dot('Cities & Knights')).toHaveAttribute('aria-current', 'true');
      // Its own tutorial and its own setup, never the base game's.
      expect(screen.getAllByRole('link', { name: /Tutorial/ })[0]).toHaveAttribute(
        'href',
        expect.stringContaining('Cities'),
      );
      openSetup();
      expect(screen.getByRole('checkbox', { name: /barbarian ship on the starting space/ })).toBeInTheDocument();
      expect(screen.queryByText(/Add the 4 small sea frames/)).not.toBeInTheDocument();

      fireEvent.click(dot('Base game'));
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.pdf');
      expect(screen.getByRole('heading', { level: 1, name: 'Catan' })).toBeInTheDocument();
    });

    it('keeps the header 16px above the card or the rulebook, open or closed', () => {
      renderAt('/rules/catan', false);
      expect(screen.getByRole('banner')).toHaveClass('mb-4');
      fireEvent.click(screen.getByRole('button', { name: 'Close Rule Helper' }));
      expect(screen.getByRole('banner')).toHaveClass('mb-4');
    });

    it('pages to an add-on with no rulebook, whose page says so, and back', async () => {
      const catan = SHELF.find((g) => g.slug === 'catan')!;
      const dunwich = {
        slug: 'dunwich',
        name: 'Dunwich Horror',
        kind: 'expansion',
        min: catan.min,
        max: catan.max,
        players: catan.players,
        dur: catan.dur,
        mins: catan.mins,
        short: 'To the village of Dunwich.',
      } as unknown as NonNullable<typeof catan.subgames>[number];
      const other = { ...dunwich, slug: 'other', name: 'Other Horror', short: 'Elsewhere.' };
      const arkham = { ...catan, slug: 'arkham', name: 'Arkham', subgames: [other, dunwich] };
      renderAt('/rules/arkham', { collection: [arkham] });
      expect(within(versions()).getAllByRole('button')).toHaveLength(3);
      fireEvent.click(dot('Dunwich Horror'));
      expect(screen.getByRole('heading', { level: 1, name: 'Dunwich Horror' })).toBeInTheDocument();
      expect(screen.getByText('No rulebook for Dunwich Horror yet. It will be here once we do.')).toBeInTheDocument();
      expect(screen.getByText('To the village of Dunwich.')).toBeInTheDocument();
      expect(dot('Dunwich Horror')).toHaveAttribute('aria-current', 'true');
      fireEvent.click(dot('Base game'));
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.pdf');
      expect(screen.getByRole('heading', { level: 1, name: 'Arkham' })).toBeInTheDocument();
    });

    it('asks how many are playing in the Setup card, and the steps follow the count', () => {
      renderAt('/rules/catan', false);
      expect(screen.getByText('How many are playing?')).toBeInTheDocument();
      fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '5' }));
      expect(screen.getByRole('checkbox', { name: /4 small frame pieces/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Change:/ })).not.toBeInTheDocument();
    });

    it('opens on the version its address names', async () => {
      renderAt('/rules/catan/cities-and-knights', false);
      expect(dot('Cities & Knights')).toHaveAttribute('aria-current', 'true');
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.cities-and-knights.pdf');
      openSetup();
      const card = screen.getByRole('region', { name: 'Setup for Catan' });
      expect(within(card).getByRole('checkbox', { name: /barbarian ship on the starting space/ })).toBeInTheDocument();
      expect(within(card).queryByText(/small frame pieces/)).not.toBeInTheDocument();
    });

    it("shows the game's players, time, difficulty and keywords under its line", () => {
      renderAt('/rules/catan', false);
      const header = document.querySelector('header') as HTMLElement;
      expect(within(header).getByText(/3–4|3–6/)).toBeInTheDocument();
      expect(within(header).getByText('Strategy')).toBeInTheDocument();
    });
  });

  describe('the difficulty under a version’s title', () => {
    // Catan weighs 3.4 and Ticket to Ride 1.8; Cities & Knights has no weight of its own, Europe 2.6.
    const weighed = SHELF.map((g) => {
      if (g.slug === 'catan') return { ...g, weight: 3.4 };
      if (g.slug !== 'ticket-to-ride') return g;
      return { ...g, weight: 1.8, subgames: g.subgames?.map((s) => (s.slug === 'europe' ? { ...s, weight: 2.6 } : s)) };
    });
    const difficulty = (path: string) => {
      renderAt(path, { collection: weighed });
      return [...(document.querySelector('header') as HTMLElement).querySelectorAll('.sr-only')]
        .map((e) => e.textContent)
        .find((t) => t?.startsWith('Difficulty'));
    };

    it('is the base game’s for an add-on with none of its own', () => {
      expect(difficulty('/rules/catan/cities-and-knights')).toBe('Difficulty: Heavy to learn');
    });

    it('is the add-on’s own when it has one', () => {
      expect(difficulty('/rules/ticket-to-ride/europe')).toBe('Difficulty: Medium to learn');
    });
  });

  describe('rulebook tabs', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());
    const tabs = () => screen.getByLabelText('Rulebooks', { selector: 'nav' });
    // The reader loads lazily, so it is waited for.
    const viewer = () => screen.findByLabelText(/ rules$/, { selector: 'section' });

    it('names the kind of a tab on the tab that has one, and only where the label does not say it', () => {
      renderAt('/rules/one-night-werewolf');
      const chips = [...tabs().querySelectorAll('.kind-chip')];
      expect(chips.map((c) => c.textContent)).toEqual(['expansion']);
      expect(chips[0]!.closest('a')).toHaveTextContent(/^Daybreak/);
    });

    it('draws a note of its own around the PDF links when the reader fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      renderAt('/rules/one-night-werewolf/vampire');
      const download = await screen.findByRole('link', { name: /Download PDF/ });
      expect(download.closest('div')).toHaveClass('mb-2', 'flex', 'justify-end', 'gap-1');
    });

    it('shows no tabs for a game with one rulebook', () => {
      renderAt('/rules/7-wonders');
      expect(screen.queryByRole('navigation', { name: 'Rulebooks' })).not.toBeInTheDocument();
    });

    it("gives a game that plays box after box no tab strip: Setup's own picker chooses the game", async () => {
      renderAt('/rules/hogwarts-battle/game-4');
      expect(screen.queryByRole('navigation', { name: 'Rulebooks' })).not.toBeInTheDocument();
      expect(await viewer()).toHaveAttribute('data-src', '/rules/hogwarts-battle.game-4.pdf');
      expect(await viewer()).toHaveAccessibleName('Hogwarts Battle: Game 4 rules');
    });

    it('opens on the base game, with a tab per add-on', async () => {
      renderAt('/rules/catan');
      const links = within(tabs()).getAllByRole('link');
      expect(links.map((l) => l.textContent)).toEqual(['Base game', '5–6 Player Extension', 'Cities & Knights']);
      expect(links[0]).toHaveAttribute('aria-current', 'page');
      expect(links[1]).not.toHaveAttribute('aria-current');
      expect(links[1]).toHaveAttribute('href', '/rules/catan/5-6-player-extension');
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.pdf');
    });

    it('gives a deck game its own setup card for its own count, and the overview none', () => {
      localStorage.setItem('gameroom:players:card-deck.euchre', JSON.stringify({ players: 4, part: null }));
      const { unmount } = renderAt('/rules/card-deck/euchre');
      // The count is set under the title, never on the button.
      expect(screen.queryByRole('button', { name: /^Players:/ })).not.toBeInTheDocument();
      openSetup();
      expect(screen.getByRole('checkbox', { name: /Use 24 cards/ })).toBeInTheDocument();
      unmount();
      renderAt('/rules/card-deck');
      expect(screen.queryByRole('button', { name: 'Setup' })).not.toBeInTheDocument();
    });

    it("shows a deck game's rulebook with no tab strip, and the game's own name as its heading", async () => {
      localStorage.setItem('gameroom:players:card-deck.euchre', JSON.stringify({ players: 4, part: null }));
      renderAt('/rules/card-deck/euchre');
      expect(screen.queryByRole('navigation', { name: 'Rulebooks' })).not.toBeInTheDocument();
      expect(await viewer()).toHaveAttribute('data-src', '/rules/card-deck.euchre.pdf');
      expect(await viewer()).toHaveAccessibleName('Euchre rules');
      expect(screen.getByRole('link', { name: DOWNLOAD })).toHaveAttribute('href', '/rules/card-deck.euchre.pdf');
      expect(screen.getByText(/two jacks that outrank everything/)).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: 'Euchre' })).toBeInTheDocument();
    });

    it("sends an unknown deck game to the deck's overview", () => {
      renderAt('/rules/card-deck/mahjong');
      expect(screen.getByRole('heading', { name: 'Card Deck' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: / rules$/ })).not.toBeInTheDocument();
    });

    it('switches tabs in place, so Back still returns to the list it came from', () => {
      const router = renderTabbed(
        // In its frame, as main.tsx routes it: the frame draws Back.
        <PageFrame fallback={null}>
          <FilterProvider>
            <RulesPage />
          </FilterProvider>
        </PageFrame>,
        ['/?p=5', { pathname: '/rules/catan', state: FROM_LIST }],
        '/rules/:slug/:part?',
      );
      fireEvent.click(within(tabs()).getByRole('link', { name: '5–6 Player Extension' }));
      expect(router.state.historyAction).toBe('REPLACE');
      expect(router.state.location).toMatchObject({
        pathname: '/rules/catan/5-6-player-extension',
        state: { fromList: true },
      });

      fireEvent.click(screen.getByRole('link', { name: /^← The Game Room$/ }));
      expect(router.state.location).toMatchObject({ pathname: '/', search: '?p=5' });
    });

    it('scrolls the tab strip sideways to the chosen tab, and only the strip', () => {
      // jsdom has no layout: place Cities & Knights 300px into the strip, and record
      // which elements get scrolled where.
      const offset = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.textContent === 'Cities & Knights' ? 300 : 0;
      });
      const scrolled: [Element, number][] = [];
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
      Object.defineProperty(Element.prototype, 'scrollLeft', {
        configurable: true,
        get: () => 0,
        set(this: Element, v: number) {
          scrolled.push([this, v]);
        },
      });
      try {
        renderAt('/rules/catan/cities-and-knights');
        // 48px short of it, clear of the strip's faded edge.
        expect(scrolled).toEqual([[tabs(), 252]]);
      } finally {
        offset.mockRestore();
        if (original) Object.defineProperty(Element.prototype, 'scrollLeft', original);
        else delete (Element.prototype as Partial<Element>).scrollLeft;
      }
    });

    it('scrolls to the chosen tab from where the strip itself starts', () => {
      const offset = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
        this: HTMLElement,
      ) {
        if (this.textContent === 'Cities & Knights') return 300;
        return this.classList.contains('rules-books') ? 10 : 0;
      });
      const scrolled: number[] = [];
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
      Object.defineProperty(Element.prototype, 'scrollLeft', {
        configurable: true,
        get: () => 0,
        set(v: number) {
          scrolled.push(v);
        },
      });
      try {
        renderAt('/rules/catan/cities-and-knights');
        expect(scrolled).toEqual([242]);
      } finally {
        offset.mockRestore();
        if (original) Object.defineProperty(Element.prototype, 'scrollLeft', original);
        else delete (Element.prototype as Partial<Element>).scrollLeft;
      }
    });

    it('fades the strip at an end with tabs past it, and leaves a scroll by hand where it is', () => {
      // jsdom has no layout: a 300px strip holding 900px of tabs.
      let left = 0;
      const sets: number[] = [];
      const restore = [
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300),
        vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900),
      ];
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
      Object.defineProperty(Element.prototype, 'scrollLeft', {
        configurable: true,
        get: () => left,
        set(v: number) {
          sets.push(v);
          left = v;
        },
      });
      try {
        renderAt('/rules/catan');
        expect(tabs()).toHaveClass('fade-end');
        expect(tabs()).not.toHaveClass('fade-start');

        left = 200;
        fireEvent.scroll(tabs());
        expect(tabs()).toHaveClass('fade-start', 'fade-end');
        left = 600;
        fireEvent.scroll(tabs());
        expect(tabs()).toHaveClass('fade-start');
        expect(tabs()).not.toHaveClass('fade-end');
        // Only the opening scroll to the chosen tab; the strip re-rendered
        // as its fades changed without being snapped back.
        expect(sets).toEqual([0]);
      } finally {
        restore.forEach((r) => r.mockRestore());
        if (original) Object.defineProperty(Element.prototype, 'scrollLeft', original);
        else delete (Element.prototype as Partial<Element>).scrollLeft;
      }
    });

    it('brings a tab reached by keyboard clear of the faded edges', () => {
      // jsdom has no layout: a 300px strip; each tab 60px wide at a set offset.
      const at: Record<string, number> = { 'Base game': 0, '5–6 Player Extension': 280, 'Cities & Knights': 220 };
      let left = 0;
      const restore = [
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300),
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60),
        vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
          return at[this.textContent ?? ''] ?? 0;
        }),
      ];
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollLeft');
      Object.defineProperty(Element.prototype, 'scrollLeft', {
        configurable: true,
        get: () => left,
        set(v: number) {
          left = v;
        },
      });
      try {
        renderAt('/rules/catan');
        const tab = (name: string) => within(tabs()).getByRole('link', { name });
        // Past the right edge: scrolled until its end is 48px clear.
        fireEvent.focus(tab('5–6 Player Extension'));
        expect(left).toBe(88);
        // Inside the left fade: scrolled back until its start is 48px clear.
        left = 200;
        fireEvent.focus(tab('Cities & Knights'));
        expect(left).toBe(172);
        // Well inside: left alone.
        left = 172;
        fireEvent.focus(tab('5–6 Player Extension'));
        expect(left).toBe(172);
      } finally {
        restore.forEach((r) => r.mockRestore());
        if (original) Object.defineProperty(Element.prototype, 'scrollLeft', original);
        else delete (Element.prototype as Partial<Element>).scrollLeft;
      }
    });

    it('asks the rules assistant about the rulebook on screen', async () => {
      const fetchMock = vi.fn(async () => ({ ok: false, status: 500 }) as Response);
      vi.stubGlobal('fetch', fetchMock);
      try {
        renderAt('/rules/catan/cities-and-knights');
        fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
        fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Barbarians?' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText(/something went wrong/);
        expect(body(fetchMock)).toMatchObject({ slug: 'catan', parts: ['cities-and-knights'] });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('tells the chat which rulebooks it reads for the tab on screen', async () => {
      const fetchMock = vi.fn(async () => ({ ok: false, status: 500 }) as Response);
      vi.stubGlobal('fetch', fetchMock);
      try {
        renderAt('/rules/hogwarts-battle/monster-box-3');
        fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
        expect(screen.getByText('Reading Monster Box 3, plus Game 1–7 and Monster Box 1–2…')).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Patronus?' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        await screen.findByText(/something went wrong/);
        expect(body(fetchMock).parts).toEqual([
          'game-2',
          'game-3',
          'game-4',
          'game-5',
          'game-6',
          'game-7',
          'monster-box-of-monsters',
          'monster-box-2',
          'monster-box-3',
        ]);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('opens a tab the assistant names in place too, keeping the way back to the list', async () => {
      const answer = new TextEncoder().encode(sse("That's in the Cities & Knights rules."));
      let read = false;
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            ({
              ok: true,
              body: {
                getReader: () => ({
                  read: async () => (read ? { done: true } : ((read = true), { done: false, value: answer })),
                }),
              },
            }) as unknown as Response,
        ),
      );
      try {
        const router = renderTabbed(
          <FilterProvider>
            <RulesPage />
          </FilterProvider>,
          ['/?p=3', { pathname: '/rules/catan', state: FROM_LIST }],
          '/rules/:slug/:part?',
        );
        fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
        fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Knights?' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        fireEvent.click(await screen.findByRole('link', { name: /Open Cities & Knights/ }));
        expect(router.state.historyAction).toBe('REPLACE');
        expect(router.state.location).toMatchObject({
          pathname: '/rules/catan/cities-and-knights',
          state: { fromList: true },
        });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("links an answer's citations to their rulebooks, each named with what it shows", async () => {
      const answer = new TextEncoder().encode(sse('Robber (Catan p. 11, 12), knights (Cities And Knights p. 4).'));
      let read = false;
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            ({
              ok: true,
              body: {
                getReader: () => ({
                  read: async () => (read ? { done: true } : ((read = true), { done: false, value: answer })),
                }),
              },
            }) as unknown as Response,
        ),
      );
      try {
        renderAt('/rules/catan/cities-and-knights');
        fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
        fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Robber?' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        expect(await screen.findByRole('link', { name: 'Base game p. 11' })).toHaveAttribute(
          'href',
          '/rules/catan.pdf#page=11',
        );
        expect(screen.getByRole('link', { name: 'p. 12, Base game' })).toHaveAttribute(
          'href',
          '/rules/catan.pdf#page=12',
        );
        expect(screen.getByRole('link', { name: 'Cities & Knights p. 4' })).toHaveAttribute(
          'href',
          '/rules/catan.cities-and-knights.pdf#page=4',
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('moves between tabs', async () => {
      renderAt('/rules/catan');
      fireEvent.click(within(tabs()).getByRole('link', { name: /Cities & Knights/ }));
      expect(await viewer()).toHaveAttribute('data-src', '/rules/catan.cities-and-knights.pdf');
      expect(within(tabs()).getByRole('link', { current: 'page' })).toHaveTextContent('Cities & Knights');
    });
  });
});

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

  it('draws the rulebook in the page, under a download link with its size from the build', async () => {
    const fetchSpy = headWith({ 'content-length': '16445120' });
    renderAt('/rules/7-wonders');

    // Named with its size, there from the first paint, whatever the HEAD later says.
    const download = screen.getByRole('link', { name: /^Download PDF 4\.6 MB$/ });
    expect(download).toHaveAttribute('href', '/rules/7-wonders.pdf');
    expect(download).toHaveAttribute('download');
    const reader = await screen.findByRole('region', { name: '7 Wonders rules' });
    expect(reader).toHaveAttribute('data-src', '/rules/7-wonders.pdf');
    // In the reader's toolbar, where a long rulebook won't bury it.
    expect(reader).toContainElement(download);
    expect(screen.queryByTitle('7 Wonders rules')).not.toBeInTheDocument();
    // The HEAD is still sent, for whether the network answers (outOfReach).
    expect(fetchSpy).toHaveBeenCalledWith('/rules/7-wonders.pdf', expect.objectContaining({ method: 'HEAD' }));
    await act(async () => {});
    expect(download).toHaveAccessibleName('Download PDF 4.6 MB');
  });

  it('ends the setup of a game whose rulebook names no starter with Pick a player to go first, not in its header', () => {
    headWith({});
    renderAt('/rules/truth-or-dare-tower?p=4');
    expect(screen.queryByRole('link', { name: 'Pick a player' })).not.toBeInTheDocument();
    openSetup();
    const link = screen.getByRole('link', { name: 'Pick a player' });
    expect(link).toHaveAttribute('href', '/first/truth-or-dare-tower');
    expect(link.closest('li')).toHaveTextContent('Pick a player to go first.');
    expect(link.closest('li')?.querySelector('a[aria-label$="page 1"]')).toBeNull();
  });

  it('has no Pick a player where the setup steps already say who starts, or nobody does', () => {
    headWith({});
    for (const slug of ['analyze-me', '7-wonders', 'uno']) {
      renderAt(`/rules/${slug}?p=4`);
      openSetup();
      expect(screen.queryByRole('link', { name: 'Pick a player' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('keeps Pick a player inside the step where the rulebook leaves the choice to the players', () => {
    headWith({});
    renderAt('/rules/taboo?p=4');
    openSetup();
    const links = screen.getAllByRole('link', { name: 'Pick a player' });
    expect(links).toHaveLength(1);
    expect(links[0]!.closest('li')).toHaveTextContent('Pick a player to decide which team goes first.');
  });

  it('has no Pick a player where the rulebook fixes the first player', () => {
    headWith({});
    renderAt('/rules/azul');
    openSetup();
    expect(screen.queryByRole('link', { name: 'Pick a player' })).not.toBeInTheDocument();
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
    const STILL_WORKS = ' The rulebook below still works.';
    const VAMPIRE = '/rules/one-night-werewolf.vampire.pdf';
    /** The service worker in charge, with these rulebooks saved. */
    const savedHere = (...saved: string[]) => {
      controlledBy();
      const match = vi.fn(async (src: string) => (saved.includes(src) ? new Response('%PDF') : undefined));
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
      await act(async () => answer(false));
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
      await act(async () => late(true));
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
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.method === 'HEAD') return { ok: false, headers: new Headers() } as Response;
      let read = false;
      const value = new TextEncoder().encode(sse(answer));
      return {
        ok: true,
        body: {
          getReader: () => ({ read: async () => (read ? { done: true } : ((read = true), { done: false, value })) }),
        },
      } as unknown as Response;
    });
  const ask = () => {
    press(document, 'Ask AI');
    fireEvent.change(screen.getByPlaceholderText('Ask a question'), { target: { value: 'Robber?' } });
    press(document, 'Send');
  };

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
  describe('Save for offline', () => {
    const SEVEN = '/rules/7-wonders.pdf';
    /**
     * A controlling service worker answers rulebook questions
     * (`asked(path)`, `saving(path)`): answer lists, or a port function.
     */
    function worker({
      asked = () => ['unsaved'],
      saving = () => ['saving', 'saved'],
    }: {
      asked?: (path: string) => SaveState[] | ((say: (state: SaveState) => void) => void);
      saving?: (path: string) => SaveState[] | ((say: (state: SaveState) => void) => void);
    } = {}) {
      const postMessage = vi.fn((message: { path: string; save: boolean }, [port]: Transferable[]) => {
        const say = (state: SaveState) => (port as MessagePort).postMessage({ path: message.path, state });
        const answers = (message.save ? saving : asked)(message.path);
        if (typeof answers === 'function') answers(say);
        else answers.forEach(say);
      });
      controlledBy(postMessage);
      return postMessage;
    }
    /** The service worker's saved rulebooks, as the page's saved check reads them. */
    const savedHere = (...saved: string[]) =>
      vi.stubGlobal('caches', {
        match: vi.fn(async (src: string) => (saved.includes(src) ? new Response('%PDF') : undefined)),
      });
    const asks = (post: ReturnType<typeof worker>) =>
      post.mock.calls.map(([m]) => `${m.path} ${m.save ? 'save' : 'ask'}`);
    /** The Save for offline button, once the page has asked the worker after its rulebook. */
    const saveButton = async () => {
      const button = await screen.findByRole('button', { name: 'Save for offline' });
      await act(async () => {});
      return button;
    };
    const links = () => screen.getByLabelText('7 Wonders rules', { selector: 'section' });

    afterEach(() => {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      delete (navigator as { connection?: unknown }).connection;
      reader.broken = 'vampire';
    });

    it('offers nothing without a service worker in charge, which would save nothing', async () => {
      const fetchSpy = headWith({});
      renderAt('/rules/7-wonders');
      await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Sav(ed|ing)/)).not.toBeInTheDocument();
      expect(document.querySelector('.rules-save')).toBeNull();
    });

    it('offers to save a large rulebook in the toolbar, described by its size, without waiting for the HEAD', async () => {
      vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));
      savedHere();
      const post = worker();
      renderAt('/rules/7-wonders');
      const button = await saveButton();
      expect(button).toHaveAccessibleDescription('4.6 MB');
      expect(asks(post)).toEqual([`${SEVEN} ask`]);
      // In the reader's toolbar, beside Download PDF and Open PDF; nothing
      // in the header.
      expect(document.querySelector('header') as HTMLElement).not.toContainElement(button);
      expect(links()).toContainElement(button);
    });

    it('points the button at the download size only where the build knows one', async () => {
      vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}));
      savedHere();
      // Unknown size, small: save is asked at once; the worker awaits a tap.
      worker({ saving: () => ['unsaved'] });
      const seven = SHELF.find((g) => g.slug === '7-wonders')!;
      renderAt('/rules/7-wonders', {
        collection: SHELF.map((g) => (g === seven ? { ...g, rulesBytes: undefined } : g)),
      });
      const button = await saveButton();
      expect(button).not.toHaveAttribute('aria-describedby');
    });

    it('saves it on a tap, saying it is saving and then that it is saved', async () => {
      headWith({});
      savedHere();
      let finish: (state: SaveState) => void = () => {};
      const post = worker({
        saving: () => (say) => {
          say('saving');
          finish = say;
        },
      });
      renderAt('/rules/7-wonders');
      fireEvent.click(await saveButton());
      expect(screen.getByText('Saving…')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Sav/ })).not.toBeInTheDocument();
      expect(asks(post)).toEqual([`${SEVEN} ask`, `${SEVEN} save`]);
      await act(async () => finish('saved'));
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      expect(screen.getByText('Saved on this device.')).toHaveAttribute('aria-live', 'polite');
    });

    it('says when a save fails, and tries again on another tap', async () => {
      headWith({});
      savedHere();
      const post = worker({ saving: () => ['saving', 'failed'] });
      renderAt('/rules/7-wonders');
      fireEvent.click(await saveButton());
      const retry = await screen.findByRole('button', { name: 'Couldn’t save. Try again' });
      fireEvent.click(retry);
      expect(asks(post)).toEqual([`${SEVEN} ask`, `${SEVEN} save`, `${SEVEN} save`]);
    });

    it('says when the device has no room for it, with nothing to try again', async () => {
      headWith({});
      savedHere();
      worker({ saving: () => ['saving', 'full'] });
      renderAt('/rules/7-wonders');
      fireEvent.click(await saveButton());
      expect(await screen.findByText('Not enough space on this device')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument();
    });

    it('says Saving… of a small rulebook from the first, then Saved, having the worker save it', async () => {
      headWith({});
      savedHere();
      let finish: (state: SaveState) => void = () => {};
      const post = worker({
        saving: () => (say) => {
          say('saving');
          finish = say;
        },
      });
      renderAt('/rules/azul');
      await vi.waitFor(() => expect(screen.getByText('Saving…')).toBeVisible());
      expect(screen.queryByRole('button', { name: 'Save for offline' })).not.toBeInTheDocument();
      expect(asks(post)).toEqual(['/rules/azul.pdf save']);
      await act(async () => finish('saved'));
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
    });

    it('says Saved of a rulebook already saved, without asking the service worker', async () => {
      headWith({});
      savedHere('/rules/azul.pdf');
      const post = worker();
      renderAt('/rules/azul');
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      await act(async () => {});
      expect(post).not.toHaveBeenCalled();
      // Saved already: nothing announced.
      expect(screen.queryByText('Saved on this device.')).not.toBeInTheDocument();
    });

    it("acts on the tab on screen, an add-on's rulebook included, announcing only a save that ends", async () => {
      headWith({});
      savedHere();
      const post = worker({ asked: (path) => [path === '/rules/catan.pdf' ? 'saved' : 'unsaved'] });
      renderAt('/rules/catan');
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      fireEvent.click(
        within(screen.getByRole('navigation', { name: 'Rulebooks' })).getByRole('link', { name: /Cities & Knights/ }),
      );
      fireEvent.click(await saveButton());
      expect(asks(post)).toEqual([
        '/rules/catan.pdf ask',
        '/rules/catan.cities-and-knights.pdf ask',
        '/rules/catan.cities-and-knights.pdf save',
      ]);
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      expect(screen.getByText('Saved on this device.')).toBeInTheDocument();
      // Back on the base game, what was said of it stands, and isn't news.
      fireEvent.click(
        within(screen.getByRole('navigation', { name: 'Rulebooks' })).getByRole('link', { name: 'Base game' }),
      );
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      expect(screen.queryByText('Saved on this device.')).not.toBeInTheDocument();
    });

    it('keeps Saved offline, and offers nothing for a rulebook offline and unsaved', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere('/rules/azul.pdf');
      const post = worker();
      const { unmount } = renderAt('/rules/azul');
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      unmount();
      renderAt('/rules/catan');
      await screen.findByRole('region', { name: 'Catan rules' });
      await act(async () => {});
      expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
      expect(post).not.toHaveBeenCalled();
    });

    it('offers nothing for a rulebook out of reach, whose notice says to tap it next time there is signal', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      reader.broken = '7-wonders';
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere();
      worker();
      renderAt('/rules/7-wonders');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Not saved on this device yet. Tap Save for offline next time you have signal.',
      );
      expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
    });

    it('says the same of a small rulebook while the browser saves data, when none saves itself', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Not saved on this device yet. Tap Save for offline next time you have signal.',
      );
    });

    it('asks again when the network comes back', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere();
      const post = worker({ saving: () => ['saving', 'saved'] });
      renderAt('/rules/one-night-werewolf/vampire');
      expect(await screen.findByText(/Not saved on this device yet/)).toBeInTheDocument();
      expect(post).not.toHaveBeenCalled();

      reader.broken = null;
      fetchSpy.mockReturnValue(new Promise(() => {}));
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      await screen.findByRole('region', { name: /Vampire rules/ });
      expect(await screen.findByText('Saved on this device')).toBeInTheDocument();
      expect(asks(post)).toEqual(['/rules/one-night-werewolf.vampire.pdf save']);
    });

    it('hides the item when the network the browser claims finds no rulebook', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      reader.broken = '7-wonders';
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
      savedHere();
      worker();
      renderAt('/rules/7-wonders');
      expect(await screen.findByRole('status')).toHaveTextContent(/Tap Save for offline next time/);
      expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
    });
  });
});

describe("RulesPage's pieces", () => {
  const headWith = () =>
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, headers: new Headers() } as Response);
  const heads = (spy: ReturnType<typeof headWith>) =>
    spy.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'HEAD').map(([url]) => url);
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

  it('asks the network about no PDF for a game it does not have, nor for a tab it does not have', () => {
    const spy = headWith();
    renderWith('/rules/does-not-exist');
    expect(screen.getByText('Game not found')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    cleanup();
    renderWith('/rules/catan/no-such-tab');
    expect(heads(spy)).not.toContain('');
    expect(heads(spy).every((url) => String(url).startsWith('/rules/'))).toBe(true);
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
    expect(document.getElementById('rules-download-size')).toBeNull();
    cleanup();
    renderWith('/rules/azul');
    await screen.findByRole('region', { name: 'Azul rules' });
    expect(document.getElementById('rules-download-size')).toHaveTextContent(/^1\.5 MB$/);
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
    await act(async () => catan.fail());
    expect(heads(spy).filter((url) => url === '/rules/catan.pdf').length).toBeGreaterThan(asked);
  });

  it.each([
    ['a network that answers', true, /couldn’t be shown here/],
    ['one that does not', false, /Not saved on this device yet/],
  ])(
    'judges a late failure of an earlier reader of the same rulebook by a HEAD of its own, on %s',
    async (_name, answers, note) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      reader.broken = null;
      // HEADs: the first reader's, the retry's (both answered), then the late failure's own.
      let sent = 0;
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        sent += 1;
        if (sent > 2 && !answers) throw new TypeError('Failed to fetch');
        return { ok: true, headers: new Headers() } as Response;
      });
      renderWith('/rules/catan');
      await screen.findByRole('region', { name: 'Catan rules' });
      const first = reader.failers.find((f) => f.src === '/rules/catan.pdf')!;
      await act(async () => first.fail());
      await screen.findByText(/couldn’t be shown here/);
      // The network returns: another reader, with a HEAD of its own.
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      await screen.findByRole('region', { name: 'Catan rules' });
      expect(heads(spy)).toHaveLength(2);

      await act(async () => first.fail());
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
      await act(async () => fail.fail());
      await act(async () => fail.fail());
      await screen.findByText(/couldn’t be shown here/);
      // The browser goes offline, then the first answer comes in: it is not this failure's.
      online.mockReturnValue(false);
      await act(async () => release());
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
    await act(async () => answer(false));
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
      const rule = (id: string, counts: number[]) => ({
        id,
        text: `${id} score.`,
        counts,
        outcome: null,
        sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
      });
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
      const rule = (id: string, counts: number[]) => ({
        id,
        text: `${id} score.`,
        counts,
        outcome: null,
        sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
      });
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

describe('a game with no card in code, from the cards the owner approved (#517)', () => {
  // Catan's rulebook under a slug no card is written for.
  const bare = { ...SHELF.find((g) => g.slug === 'catan')!, slug: 'no-card-game', name: 'No Card Game' };
  const setupLine = (id: string, counts: number[] | null) => ({
    id,
    text: ['Deal ', { n: '7' }, ' cards each.'],
    counts,
    level: null,
    starts: false,
    sources: [{ book: 1, page: 1, quote: 'Deal seven cards to each player' }],
  });
  const cards = (
    calculator?: object,
    scoring = true,
    extra: { kind: string; body: string }[] = [],
    setupLines: ReturnType<typeof setupLine>[] | null = [setupLine('a', null)],
  ) =>
    readCards([
      ...(setupLines
        ? [
            {
              gameId: bare.slug,
              kind: 'setup',
              body: JSON.stringify({ counts: [2, 3], levels: false, lines: setupLines }),
            },
          ]
        : []),
      ...extra.map((e) => ({ gameId: bare.slug, ...e })),
      ...(scoring
        ? [
            {
              gameId: bare.slug,
              kind: 'scoring',
              body: JSON.stringify({
                rules: [
                  {
                    id: 'r',
                    text: 'Most points wins',
                    outcome: null,
                    sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
                  },
                ],
              }),
            },
          ]
        : []),
      ...(calculator ? [{ gameId: bare.slug, kind: 'calculator', body: JSON.stringify(calculator) }] : []),
    ]);
  const renderBare = (
    calculator?: object,
    scoring = true,
    extra: { kind: string; body: string }[] = [],
    setupLines?: ReturnType<typeof setupLine>[] | null,
    path = `/rules/${bare.slug}`,
    game: typeof bare = bare,
  ) =>
    render(
      <CollectionFixture collection={[...SHELF, game]} cards={cards(calculator, scoring, extra, setupLines)}>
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

  it('shows the Scoring Rules for the count picked, and every rule until one is', () => {
    const rule = (id: string, text: string, counts: number[]) => ({
      id,
      text,
      counts,
      outcome: null,
      sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
    });
    const scoring = {
      kind: 'scoring',
      body: JSON.stringify({ rules: [rule('a', 'Two score.', [2]), rule('b', 'Three score.', [3])] }),
    };
    const { unmount } = renderBare(undefined, false, [scoring], [setupLine('s2', [2]), setupLine('s3', [3])]);
    openSetup();
    fireEvent.click(within(screen.getByRole('region', { name: /^Setup for/ })).getByRole('button', { name: '2' }));
    openGameEnd();
    const rules = () => within(screen.getByRole('region', { name: 'Scoring rules' }));
    expect(rules().getByText(/Two score/)).toBeInTheDocument();
    expect(rules().queryByText(/Three score/)).toBeNull();
    unmount();
    localStorage.clear();
    // A setup card that reads the same at every count asks for none, so Game end does.
    renderBare(undefined, false, [scoring], [setupLine('a', null)]);
    openGameEnd();
    expect(rules().getByText(/For 2 players: Two score/)).toBeInTheDocument();
    expect(rules().getByText(/For 3 players: Three score/)).toBeInTheDocument();
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' }));
    expect(screen.queryByText('How many are playing?')).toBeNull();
    expect(rules().getByText('Three score.')).toBeInTheDocument();
    expect(rules().queryByText(/Two score/)).toBeNull();
  });

  const countRule = (id: string, text: string, counts: number[] | null) => ({
    id,
    text,
    counts,
    outcome: null,
    sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
  });
  const countRules = (...rules: ReturnType<typeof countRule>[]) => ({
    kind: 'scoring',
    body: JSON.stringify({ rules }),
  });
  const chip = (n: number) => buttonIn(screen.getByLabelText('Players', { selector: '[role="group"]' }), String(n));

  it('forgets a count picked on Game end once the Setup card’s own changes, so it never comes back', () => {
    const rules = countRules(countRule('a', 'Two score.', [2]), countRule('b', 'Three score.', [3]));
    renderBare(undefined, false, [rules], [setupLine('s2', [2]), setupLine('s3', [3])]);
    openSetup();
    fireEvent.click(chip(2));
    openGameEnd();
    fireEvent.click(chip(3));
    openSetup();
    fireEvent.click(chip(2));
    openGameEnd();
    expect(chip(2)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Two score.')).toBeInTheDocument();
    expect(screen.queryByText(/Three score/)).toBeNull();
  });

  it('forgets a count picked on Game end on another rulebook’s tab', () => {
    const rules = countRules(countRule('a', 'Two score.', [2]), countRule('b', 'Three score.', [3]));
    renderBare(undefined, false, [rules], [setupLine('a', null)]);
    openGameEnd();
    fireEvent.click(chip(3));
    fireEvent.click(screen.getByRole('button', { name: /^Next: / }));
    openGameEnd();
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
    expect(chip(3)).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the Game end tab and its picker where no rule is for the count picked', () => {
    renderBare(undefined, false, [countRules(countRule('a', 'Two score.', [2]))], [setupLine('a', null)]);
    openGameEnd();
    fireEvent.click(chip(3));
    expect(chip(3)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/Two score/)).toBeNull();
  });

  it('offers the counts the game seats where it has no setup card', () => {
    const rules = countRules(countRule('a', 'Most points.', null), countRule('b', 'Three score.', [3]));
    renderBare(undefined, false, [rules], null, `/rules/${bare.slug}`, { ...bare, min: 2, max: 4 });
    openGameEnd();
    expect(
      within(screen.getByRole('group', { name: 'Players' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2', '3', '4']);
  });

  it('asks no count on Game end where every count reads the same rules', () => {
    renderBare(undefined, true, [], null);
    openGameEnd();
    expect(screen.queryByRole('group', { name: 'Players' })).toBeNull();
  });

  it('shows its setup card, and a Score link where the calculator can be played', () => {
    renderBare({
      type: 'scoreboard',
      targetByCount: null,
      tokens: null,
      target: null,
      rounds: null,
      direction: 'high',
      start: 0,
      negatives: false,
      sources: [{ book: 1, page: 1, quote: 'q' }],
    });
    openGameEnd();
    expect(screen.getByRole('link', { name: /Score/ })).toHaveAttribute('href', `/score/${bare.slug}`);
    // The Scoring Rules sit in the same tab, above the Score button.
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    openSetup();
    expect(screen.getByRole('checkbox', { name: /Deal 7 cards each/ })).toBeInTheDocument();
  });

  it('shows its Scoring Rules in the Game end tab, with no Score link, where there is no calculator to play', () => {
    renderBare({ type: 'none', why: 'A co-op.', sources: [] });
    expect(screen.queryByRole('link', { name: /Score/ })).not.toBeInTheDocument();
    openGameEnd();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('shows its Scoring Rules with no note when it has no calculator card at all, and no Game end tab when it has no rules either', () => {
    const { unmount } = renderBare(undefined);
    openGameEnd();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
    unmount();
    renderBare(undefined, false);
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(screen.queryByRole('button', { name: 'Game end' })).not.toBeInTheDocument();
  });

  const coop = { ...bare, kw: ['cooperative' as const] };

  it('tells a visitor no points are kept in a co-op with no calculator, as the first of the Scoring Rules', () => {
    renderBare(
      { type: 'none', why: 'A co-op: you win or lose together.', sources: [] },
      true,
      [],
      undefined,
      undefined,
      coop,
    );
    openGameEnd();
    expect(screen.getByText('No points are kept. You win or lose together.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open issue/ })).not.toBeInTheDocument();
  });

  it('tells a visitor a custom calculator is wanted, with a link to open an issue', () => {
    renderBare({ type: 'needs-custom', reason: 'Sets are scored each round.', sources: [] });
    openGameEnd();
    expect(screen.getByText('Sets are scored each round.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open issue/ });
    expect(link.getAttribute('href')).toContain('https://github.com/jbhirsh/BoardGames/issues/new?');
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
  });

  it('shows no "No points are kept" line for a game whose calculator scores points, or that has none at all', () => {
    const { unmount } = renderBare(undefined);
    openGameEnd();
    expect(screen.queryByText(/No points are kept/)).toBeNull();
    unmount();
    renderBare({ type: 'needs-custom', reason: 'Sets are scored each round.', sources: [] });
    openGameEnd();
    expect(screen.queryByText(/No points are kept/)).toBeNull();
  });

  it('never says a game that is not a co-op is won or lost together, and gives it no empty Game end tab', () => {
    const none = { type: 'none', why: 'Win or lose.', sources: [] };
    const { unmount } = renderBare(none);
    openGameEnd();
    expect(screen.getByRole('region', { name: 'Scoring rules' })).toBeInTheDocument();
    expect(screen.queryByText(/No points are kept/)).toBeNull();
    unmount();
    renderBare(none, false);
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(screen.queryByRole('button', { name: 'Game end' })).not.toBeInTheDocument();
  });

  it('asks for a calculator a co-op still needs, and never says it keeps no points', () => {
    renderBare({ type: 'needs-custom', reason: 'Draws a track.', sources: [] }, false, [], undefined, undefined, coop);
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    fireEvent.click(screen.getByRole('button', { name: 'Game end' }));
    expect(screen.getByRole('link', { name: /Open issue/ })).toBeInTheDocument();
    expect(screen.queryByText(/No points are kept/)).toBeNull();
  });

  it('has a Game end tab for a co-op’s calculator note even when no rule line is its own', () => {
    renderBare({ type: 'none', why: 'A co-op.', sources: [] }, false, [], undefined, undefined, coop);
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Game end' }),
    );
    expect(screen.getByText('No points are kept. You win or lose together.')).toBeInTheDocument();
  });

  it('opens the Rule Helper shut, though the card’s steps differ by count', () => {
    renderBare(undefined, true, [], [setupLine('a', [2])]);
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'false');
  });

  describe('which tab the Rule Helper opens on', () => {
    const howto = [
      {
        kind: 'howto',
        body: JSON.stringify({
          lines: [{ id: 'a', section: 'turn', text: 'Draw.', counts: null, level: null, sources: [] }],
        }),
      },
    ];
    const pressed = () =>
      within(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }))
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent);

    it('stays shut on a game with no setup card', () => {
      renderBare(undefined, true, [], null);
      expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('opens on Setup, the first tab, when the card is opened, even with a How to play card', () => {
      renderBare(undefined, true, howto);
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      expect(pressed()).toEqual(['Setup']);
    });

    it('folds a finished setup into a Setup done card whose button goes to How to play', () => {
      window.localStorage.clear();
      renderBare(undefined, true, howto, [setupLine('a', null)]);
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
      const done = screen.getByRole('group', { name: 'Setup done' });
      expect(screen.getByRole('button', { name: 'Setup' }).querySelector('svg')).not.toBeNull();
      fireEvent.click(within(done).getByRole('button', { name: 'Go to How to play' }));
      expect(pressed()).toEqual(['How to play']);
      window.localStorage.clear();
    });

    it('falls back to a tab the rulebook on screen has when the one picked is not on it', async () => {
      renderBare(undefined, true, howto);
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Setup' }),
      );
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Versions' })).getByRole('button', { name: 'Cities & Knights' }),
      );
      await screen.findByRole('heading', { level: 1, name: 'Cities & Knights' });
      expect(pressed()).toHaveLength(1);
    });
  });

  it('keeps the tutorial under How to play when the game has that card, and under the tabs only without it', () => {
    const lines = [{ id: 'a', section: 'turn', text: 'Draw.', counts: null, level: null, sources: [] }];
    const howto = [{ kind: 'howto', body: JSON.stringify({ lines }) }];
    const { unmount } = renderBare(undefined, true, howto);
    const header = () => screen.getByRole('button', { name: /Rule Helper/ }).parentElement!;
    expect(within(header()).queryByRole('link', { name: 'Tutorial' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'How to play' }),
    );
    expect(screen.getByRole('link', { name: 'Tutorial' })).toBeInTheDocument();
    unmount();
    renderBare(undefined);
    expect(within(header()).queryByRole('link', { name: 'Tutorial' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(
      within(screen.getByRole('region', { name: 'Rule Helper' })).getByRole('link', { name: 'Tutorial' }),
    ).toBeInTheDocument();
  });

  it('has no tutorial anywhere for a game without one', () => {
    const lines = [{ id: 'a', section: 'turn', text: 'Draw.', counts: null, level: null, sources: [] }];
    const howto = [{ kind: 'howto', body: JSON.stringify({ lines }) }];
    const { unmount } = renderBare(undefined, true, howto, undefined, undefined, { ...bare, yt: undefined } as never);
    expect(screen.queryByRole('link', { name: /Tutorial/ })).toBeNull();
    unmount();
    renderBare(undefined, true, [], undefined, undefined, { ...bare, yt: undefined } as never);
    expect(screen.queryByRole('link', { name: /Tutorial/ })).toBeNull();
  });

  it('opens a cited rulebook page from Game end in the reader, with the line’s words marked', async () => {
    renderBare(undefined);
    openGameEnd();
    const rules = within(screen.getByRole('region', { name: 'Scoring rules' }));
    fireEvent.click(rules.getAllByRole('link')[0]!);
    expect(await screen.findByRole('region', { name: `${bare.name} rules` })).toHaveAttribute(
      'data-quote',
      'The player with the most points wins',
    );
  });

  it('takes a Game end citation to its rulebook and page by a replace that leaves the window where it is', () => {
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
      { initialEntries: [`/rules/${bare.slug}`] },
    );
    render(
      <CollectionFixture collection={[...SHELF, bare]} cards={cards(undefined)}>
        <RouterProvider router={router} />
      </CollectionFixture>,
    );
    openGameEnd();
    const rules = within(screen.getByRole('region', { name: 'Scoring rules' }));
    expect(fireEvent.click(rules.getAllByRole('link')[0]!)).toBe(false);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.search).toBe('?page=2');
    expect(router.state.location.pathname).toBe(`/rules/${bare.slug}`);
    expect(router.state.preventScrollReset).toBe(true);
  });

  it('keeps a Game end citation on the rulebook the card is shown on', () => {
    const sub = bare.subgames![0]!.slug;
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
      { initialEntries: [`/rules/${bare.slug}/${sub}`] },
    );
    render(
      <CollectionFixture collection={[...SHELF, bare]} cards={cards(undefined)}>
        <RouterProvider router={router} />
      </CollectionFixture>,
    );
    openGameEnd();
    const rules = within(screen.getByRole('region', { name: 'Scoring rules' }));
    fireEvent.click(rules.getAllByRole('link')[0]!);
    expect(router.state.location.pathname).toBe(`/rules/${bare.slug}/${sub}`);
    expect(router.state.location.search).toBe('?page=2');
  });

  describe('its How to play card in the Rule Helper (#426)', () => {
    const hline = (id: string, text: string, counts: number[] | null, level: 'new' | 'experienced' | null = null) => ({
      id,
      section: 'turn',
      text,
      counts,
      level,
      sources: [{ book: 1, page: 2, quote: 'Deal seven cards to each player' }],
    });
    const howto = (...lines: object[]) => [{ kind: 'howto', body: JSON.stringify({ lines }) }];
    beforeEach(() => localStorage.clear());
    /** Opens the Rule Helper if it is closed, on its How to play tab. */
    const openHelper = () => {
      const toggle = screen.queryByRole('button', { name: 'Rule Helper' });
      if (toggle) fireEvent.click(toggle);
      press(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }), 'How to play');
    };
    const card = () => within(screen.getByLabelText('How to play', { selector: 'div' }));

    it('gives a line no chip for a source in a book the page does not hold', () => {
      const far = { ...hline('a', 'Draw a card.', null), sources: [{ book: 9, page: 7, quote: 'Draw a card' }] };
      renderBare(undefined, true, howto(far));
      openHelper();
      expect(card().getByText('Draw a card.')).toBeInTheDocument();
      expect(card().queryByText(/p\.7/)).not.toBeInTheDocument();
    });

    it('opens on the card on the game’s own rulebook, and not on another of its tabs', () => {
      const { unmount } = renderBare(undefined, true, howto(hline('a', 'Draw a card.', null)));
      openHelper();
      expect(card().getByText('Draw a card.')).toBeInTheDocument();
      unmount();
      renderBare(
        undefined,
        true,
        howto(hline('a', 'Draw a card.', null)),
        undefined,
        `/rules/${bare.slug}/cities-and-knights`,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      expect(screen.queryByRole('button', { name: 'How to play' })).toBeNull();
      expect(screen.queryByText('Draw a card.')).toBeNull();
    });

    it('has no players row or level switch when no line is for a count or a level', () => {
      renderBare(undefined, true, howto(hline('a', 'Draw a card.', null)));
      openHelper();
      expect(card().queryByRole('group', { name: 'Players' })).toBeNull();
      expect(card().queryByRole('group', { name: 'How to play for' })).toBeNull();
    });

    it('keeps a count picked on the card even where the setup card ignores the count, and even one it lacks', () => {
      renderBare(undefined, true, howto(hline('a', 'Two draw.', [2]), hline('b', 'Five draw.', [5])));
      openHelper();
      const players = within(card().getByRole('group', { name: 'Players' }));
      expect(players.getAllByRole('button').map((b) => b.textContent)).toEqual(['2', '3', '5']);
      fireEvent.click(players.getByRole('button', { name: '5' }));
      expect(players.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true');
      expect(card().getByText('Five draw.')).toBeInTheDocument();
      expect(card().queryByText('Two draw.')).toBeNull();
      fireEvent.click(players.getByRole('button', { name: '2' }));
      expect(card().getByText('Two draw.')).toBeInTheDocument();
      expect(card().queryByText('Five draw.')).toBeNull();
    });

    it('shares its count with the setup card: one picked on either shows on both', () => {
      renderBare(undefined, true, howto(hline('a', 'Two draw.', [2]), hline('b', 'Three draw.', [3])), [
        setupLine('s2', [2]),
        setupLine('s3', [3]),
      ]);
      openHelper();
      fireEvent.click(within(card().getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' }));
      expect(card().getByText('Three draw.')).toBeInTheDocument();
      openSetup();
      const setupPlayers = within(
        screen.getByRole('region', { name: /^Setup for/ }).querySelector('[role=group]') as HTMLElement,
      );
      expect(setupPlayers.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(setupPlayers.getByRole('button', { name: '2' }));
      openHelper();
      expect(card().getByText('Two draw.')).toBeInTheDocument();
      expect(card().queryByText('Three draw.')).toBeNull();
    });

    it('with no setup card, offers the counts of its own lines in order, whatever else it has', () => {
      renderBare(
        undefined,
        true,
        howto(hline('a', 'Always.', null), hline('b', 'Ten draw.', [10, 4]), hline('c', 'Two draw.', [2])),
        null,
      );
      openHelper();
      const players = within(card().getByRole('group', { name: 'Players' }));
      expect(players.getAllByRole('button').map((b) => b.textContent)).toEqual(['2', '4', '10']);
      fireEvent.click(players.getByRole('button', { name: '10' }));
      expect(card().getByText('Ten draw.')).toBeInTheDocument();
      expect(card().getByText('Always.')).toBeInTheDocument();
    });

    it('orders the counts of the setup card and of its lines together', () => {
      renderBare(undefined, true, howto(hline('a', 'Ten draw.', [10, 4])));
      openHelper();
      const players = within(card().getByRole('group', { name: 'Players' }));
      expect(players.getAllByRole('button').map((b) => b.textContent)).toEqual(['2', '3', '4', '10']);
    });

    it('with no setup card, has a level switch when only some lines are for a level', () => {
      renderBare(undefined, true, howto(hline('a', 'Always.', null), hline('b', 'Extras.', null, 'experienced')), null);
      openHelper();
      expect(card().queryByText('Extras.')).toBeNull();
      fireEvent.click(card().getByRole('button', { name: 'Experienced' }));
      expect(card().getByText('Extras.')).toBeInTheDocument();
      expect(card().getByText('Always.')).toBeInTheDocument();
    });

    it('opens the rulebook at a line’s page, in place, with its words marked', () => {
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
        { initialEntries: [`/rules/${bare.slug}`] },
      );
      render(
        <CollectionFixture
          collection={[...SHELF, bare]}
          cards={cards(undefined, true, howto(hline('a', 'Draw.', null)))}
        >
          <RouterProvider router={router} />
        </CollectionFixture>,
      );
      openHelper();
      expect(fireEvent.click(card().getByRole('link', { name: /p\.2$/ }))).toBe(false);
      expect(router.state.historyAction).toBe('REPLACE');
      expect(router.state.location.search).toBe('?page=2');
      expect(entryState(router)).toMatchObject({ quote: 'Deal seven cards to each player' });
      expect(router.state.preventScrollReset).toBe(true);
    });

    it('has its own level switch where a line is for one level, starting on new players', () => {
      renderBare(
        undefined,
        true,
        howto(hline('a', 'Skip the extras.', null, 'new'), hline('b', 'Use the extras.', null, 'experienced')),
      );
      openHelper();
      expect(card().getByText('Skip the extras.')).toBeInTheDocument();
      expect(card().queryByText('Use the extras.')).toBeNull();
      fireEvent.click(card().getByRole('button', { name: 'Experienced' }));
      expect(card().getByText('Use the extras.')).toBeInTheDocument();
      expect(card().queryByText('Skip the extras.')).toBeNull();
      fireEvent.click(card().getByRole('button', { name: 'New players' }));
      expect(card().getByText('Skip the extras.')).toBeInTheDocument();
    });
  });
});

describe('a game inside a game, with a card of its own (#575)', () => {
  const part = '5-6-player-extension';
  const own = {
    counts: [5, 6],
    levels: false,
    lines: [
      {
        id: 'a',
        text: ['Use the frame pieces.'],
        counts: null,
        level: null,
        starts: false,
        sources: [{ book: 1, page: 2, quote: 'Use the frame pieces' }],
      },
      {
        id: 'b',
        text: ['Deal the base cards.'],
        counts: null,
        level: null,
        starts: false,
        sources: [{ book: 2, page: 4, quote: 'Deal the base cards' }],
      },
    ],
  };
  const cards = (gameId: string) => readCards([{ gameId, kind: 'setup', body: JSON.stringify(own) }]);
  const open = (gameId: string) =>
    render(
      <CollectionFixture collection={SHELF} cards={cards(gameId)}>
        <MemoryRouter initialEntries={[`/rules/catan/${part}`]}>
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

  it('shows the card kept for it under game.part, its own book’s chip tagged with the tab’s name', () => {
    open(`catan.${part}`);
    openSetup();
    expect(screen.getByRole('checkbox', { name: /Use the frame pieces/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Deal the base cards/ })).toBeInTheDocument();
    expect(screen.getByText(/p\.2/)).toHaveTextContent(/^\S.*p\.2/);
    expect(screen.getByText('p.4')).toBeInTheDocument();
  });

  it('shows no card for it from a card kept only for the game under another key', () => {
    open('catan.some-other-part');
    expect(screen.queryByRole('checkbox', { name: /Use the frame pieces/ })).not.toBeInTheDocument();
  });
});

describe('which rulebook a stored card’s own book is, and what it is called', () => {
  const lines = [
    { id: 'a', text: ['Use the frame pieces.'], counts: null, level: null, starts: false },
    { id: 'b', text: ['Deal the base cards.'], counts: null, level: null, starts: false },
  ].map((l, i) => ({ ...l, book: i + 1, page: 2 + i * 2, quote: 'Use the frame pieces' }));
  const body = JSON.stringify({ counts: [5, 6], levels: false, lines });
  // Renamed, so no setup card in code answers for it or its tabs.
  const werewolf = { ...SHELF.find((g) => g.slug === 'one-night-werewolf')!, slug: 'night' };
  const [daybreak, vampire] = werewolf.subgames!;
  // Extensions play atop the game; an expansion's tab shows a setup card only if code has one.
  const extended = { ...werewolf, subgames: [daybreak!, { ...vampire!, kind: 'extension' as const }] };
  const open = (
    path: string,
    kept: string,
    collection = SHELF,
    cards = readCards([{ gameId: kept, kind: 'setup', body }]),
  ) => {
    reader.broken = null;
    render(
      <CollectionFixture collection={collection} cards={cards}>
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
    openSetup();
  };

  it('tags the chip of an extension’s own book with the label of that extension, not another game inside', () => {
    open('/rules/night/vampire', 'night.vampire', [extended]);
    expect(screen.getByText(`${vampire!.rulesLabel ?? vampire!.name} p.2`).closest('a')).toHaveAttribute(
      'href',
      `${vampire!.rules}#page=2`,
    );
    expect(screen.getByText('p.4').closest('a')).toHaveAttribute('href', `${werewolf.rules}#page=4`);
  });

  it('shows the card kept for an expansion with a rulebook of its own, though none is written in code for it', () => {
    open('/rules/night/vampire', 'night.vampire', [werewolf]);
    expect(screen.getByRole('checkbox', { name: /Use the frame pieces/ })).toBeInTheDocument();
    // Its own book's chip names the expansion, as an extension's does.
    expect(screen.getByText(`${vampire!.rulesLabel ?? vampire!.name} p.2`)).toBeInTheDocument();
  });

  it('leaves the chip of a game inside that is no add-on untagged, its own book still the one it opens', () => {
    const alone = { ...werewolf, subgames: [daybreak!, { ...vampire!, kind: 'card-game' as const }] };
    open('/rules/night/vampire', 'night.vampire', [alone]);
    expect(screen.queryByText(/\S p\.2$/)).not.toBeInTheDocument();
    expect(screen.getByText('p.2').closest('a')).toHaveAttribute('href', `${werewolf.rules}#page=2`);
  });

  it('shows no chip for a source in a book the page does not hold, on a part’s card or the game’s', () => {
    const far = readCards([
      {
        gameId: 'night',
        kind: 'setup',
        body: JSON.stringify({
          counts: [3, 4],
          levels: false,
          lines: [
            {
              id: 'a',
              text: ['Shuffle the base deck.'],
              counts: null,
              level: null,
              starts: false,
              sources: [{ book: 9, page: 7, quote: 'Shuffle the base deck' }],
            },
          ],
        }),
      },
    ]);
    open('/rules/night/vampire', 'night.other', [extended], far);
    expect(screen.getByRole('checkbox', { name: /Shuffle the base deck/ })).toBeInTheDocument();
    expect(screen.queryByText(/p\.7/)).not.toBeInTheDocument();
  });

  it('tags nothing when the card kept is the game’s own, shown on a tab with no card of its own', () => {
    open('/rules/night/vampire', 'night', [extended]);
    expect(screen.queryByText(/\S p\.2$/)).not.toBeInTheDocument();
    expect(screen.getByText('p.2').closest('a')).toHaveAttribute('href', `${werewolf.rules}#page=2`);
  });

  it('tags the chip of a tab of the game’s own, found by its slug among the game’s tabs', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    const tabbed = {
      ...azul,
      subgames: undefined,
      moreRules: [
        { slug: 'first', label: 'First Tab', pdf: '/rules/azul-first.pdf' },
        { slug: 'second', label: 'Second Tab', pdf: '/rules/azul-second.pdf' },
      ],
    };
    open('/rules/azul/second', 'azul.second', [tabbed]);
    const chip = screen.getByText('Second Tab p.2');
    expect(chip.closest('a')).toHaveAttribute('href', '/rules/azul-second.pdf#page=2');
  });
});

describe("RulesPage's differences from our box", () => {
  afterEach(() => vi.restoreAllMocks());
  const changes = [{ says: 'Player aid', use: 'Building costs card' }];
  const collection = SHELF.map((g) => (g.name === '7 Wonders' ? { ...g, rulesChanges: changes } : g));
  const buttons = () => screen.queryAllByRole('button', { name: 'Adjusted for our box' });

  it('says so under the Rule Helper tabs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, headers: new Headers() } as Response);
    renderAt('/rules/7-wonders', { collection });
    await screen.findByRole('region', { name: '7 Wonders rules' });
    const toggle = screen.queryByRole('button', { name: 'Rule Helper' });
    if (toggle) fireEvent.click(toggle);
    expect(buttons()).toHaveLength(1);
    fireEvent.click(buttons()[0]);
    expect(screen.getByRole('dialog', { name: 'Our older box' })).toHaveTextContent('Building costs card');
  });

  it('says nothing for a rulebook with no differences', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, headers: new Headers() } as Response);
    renderAt('/rules/7-wonders', { collection: SHELF });
    await screen.findByRole('region', { name: '7 Wonders rules' });
    expect(buttons()).toHaveLength(0);
  });
});

describe('a game whose extension seats more players (Catan’s 5 and 6)', () => {
  const step = (text: string) => ({ id: text, text: [text], counts: null, level: null, starts: false, book: 1 });
  // A step for each count, so the card asks how many are playing.
  const card = (gameId: string, counts: number[], text: string) => ({
    gameId,
    kind: 'setup',
    body: JSON.stringify({
      counts,
      levels: false,
      lines: counts.map((n) => ({ ...step(`${text} ${n}`), counts: [n], page: 1, quote: text })),
    }),
  });
  // Renamed, so no setup card in code answers for it or its tabs.
  const werewolf = { ...SHELF.find((g) => g.slug === 'one-night-werewolf')!, slug: 'night' };
  const [daybreak, vampire] = werewolf.subgames!;
  let label: string | undefined;
  beforeEach(() => {
    label = 'Vamps';
  });
  const game = (kind: 'extension' | 'expansion') => ({
    ...werewolf,
    subgames: [daybreak!, { ...vampire!, kind, rulesLabel: label }],
  });
  const base = card('night', [3, 4], 'Deal the base cards');
  const more = card('night.vampire', [5, 6], 'Deal the extension cards');
  const counts = (path: string, rows: ReturnType<typeof card>[], kind: 'extension' | 'expansion' = 'extension') => {
    localStorage.clear();
    render(
      <CollectionFixture collection={[game(kind)]} cards={readCards(rows)}>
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
    if (!rows.some((r) => r.gameId === 'night')) return null;
    openSetup();
    const region = screen.getByLabelText(/^Setup for/, { selector: 'section' });
    return within(region.querySelector('[role=group]') as HTMLElement)
      .getAllByRole('button')
      .map((b) => b.textContent);
  };

  it('offers them on the game’s own tab, with the extension’s steps', () => {
    expect(counts('/rules/night', [base, more])).toEqual(['3', '4', '5', '6']);
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(screen.getByRole('checkbox', { name: /Deal the extension cards/ })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Deal the base cards/ })).not.toBeInTheDocument();
  });

  it.each([
    ['its rulebook’s label', 'Vamps'],
    ['its name, where it has none', undefined],
  ])('tags those steps’ pages with %s', (_, own) => {
    label = own;
    counts('/rules/night', [base, more]);
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(screen.getByText(`${own ?? vampire!.name} p.1`)).toBeInTheDocument();
  });

  it('does not offer them on another add-on’s own tab', () => {
    const own = card(`night.${daybreak!.slug}`, [1, 2], 'Deal the daybreak cards');
    expect(counts(`/rules/night/${daybreak!.slug}`, [own, base, more])).toEqual(['1', '2']);
  });

  it('does not offer an expansion’s counts', () => {
    expect(counts('/rules/night', [base, more], 'expansion')).toEqual(['3', '4']);
  });

  it('needs a card of the game’s own to add them to', () => {
    counts('/rules/night', [more]);
    expect(screen.queryByRole('tab', { name: 'Setup' })).not.toBeInTheDocument();
  });
});

describe("the owner's campaign tab", () => {
  // The tab's own chunk, loaded once, so no test is timed loading it.
  beforeAll(async () => {
    await import('../components/HogwartsCampaign');
  });
  afterEach(() => localStorage.removeItem('gameroom:owner'));
  const owner = () => {
    localStorage.setItem('gameroom:owner', '1');
    return vi.fn(() => ({ session: { admin: true } }));
  };
  const tabs = () =>
    within(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }))
      .getAllByRole('button')
      .map((b) => b.textContent);
  const openHelper = () => fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));

  const asOwner = () => {
    const session = owner();
    stubGraphql({ Session: session, Plays: () => ({ plays: [] }), CampaignStart: () => ({ campaignStart: null }) });
    return session;
  };

  it('asks no other game’s page who she is', async () => {
    const session = asOwner();
    renderAt('/rules/azul', false);
    await act(async () => {});
    expect(session).not.toHaveBeenCalled();
  });

  it('is on that game for the owner, after the other tabs', async () => {
    asOwner();
    renderAt('/rules/hogwarts-battle', false);
    await act(async () => {});
    openHelper();
    expect(tabs()).toEqual(['Setup', 'How to play', 'Campaign']);
  });

  it('draws the campaign in that tab', async () => {
    asOwner();
    renderAt('/rules/hogwarts-battle', false);
    await act(async () => {});
    openHelper();
    // act shows the lazy tab at once, where waiting for it sits out React's 300 ms hold on a fallback.
    await act(async () => press(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }), 'Campaign'));
    expect(screen.getByLabelText('Campaign map', { selector: 'section' })).toBeInTheDocument();
  });

  it('is not there for a visitor, who asks for no session and no plays', async () => {
    const spy = stubGraphql({ Session: () => ({ session: { admin: true } }) });
    renderAt('/rules/hogwarts-battle', false);
    await act(async () => {});
    openHelper();
    expect(tabs()).not.toContain('Campaign');
    // The game's own rule pictures, and nothing of the owner's.
    expect(operations(spy).map((o) => o.operationName)).toEqual(['RulePictures']);
  });

  it('holds its tab while the session is asked', async () => {
    owner();
    stubGraphql({ Session: () => new Promise(() => {}) });
    renderAt('/rules/hogwarts-battle', false);
    openHelper();
    expect(tabs()).toContain('Campaign');
    press(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }), 'Campaign');
    expect(screen.getByText('Loading…')).toHaveAttribute('role', 'status');
  });

  it('is open already when the campaign’s own address sent the page here', async () => {
    const session = owner();
    stubGraphql({ Session: session, Plays: () => ({ plays: [] }), CampaignStart: () => ({ campaignStart: null }) });
    render(
      <CollectionFixture collection={SHELF}>
        <MemoryRouter initialEntries={[{ pathname: '/rules/hogwarts-battle', state: { helper: 'campaign' } }]}>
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
    expect(await screen.findByLabelText('Campaign map', { selector: 'section' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close Rule Helper' })).toBeInTheDocument();
  });
});

it("opens a setup step's page in the game's own rulebook on a tab with no setup card of its own", () => {
  const cards = readCards(SETUP_CARDS.filter((c) => c.gameId === 'catan'));
  const router = createMemoryRouter(
    [
      {
        path: '/rules/:slug/:part?',
        element: (
          <CollectionFixture collection={TABBED} cards={cards}>
            <FilterProvider>
              <RulesPage />
            </FilterProvider>
          </CollectionFixture>
        ),
      },
    ],
    { initialEntries: ['/rules/catan/5-6-player-extension'] },
  );
  render(<RouterProvider router={router} />);
  openSetup();
  fireEvent.click(screen.getByRole('button', { name: '3' }));
  fireEvent.click(screen.getAllByRole('link', { name: /p\./ })[0]!);
  expect(router.state.location.pathname).toBe('/rules/catan');
});
