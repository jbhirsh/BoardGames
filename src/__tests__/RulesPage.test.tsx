import { openGameEnd, openHowToPlay, openSetup } from './helpers/ruleHelper';
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import PageFrame from '../components/PageFrame';
import { FROM_LIST } from '../utils/fromList';
import { renderRouted } from './routed';
import type { ReactElement } from 'react';
import type { InitialEntry } from 'react-router';
import { COLLECTION } from './helpers/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { TABBED } from './helpers/tabbed';
import { buttonIn, buttonsIn, press } from './helpers/buttons';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { readCards } from '../data/gameCards';
import { operations, stubGraphql } from './helpers/graphqlFetch';

/** The Download PDF link's name: its words, then its size once known. */
const DOWNLOAD = /^Download PDF( \d+(\.\d)? [KM]B)?$/;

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
    expect(screen.queryByRole('link', { name: 'Open the full score page' })).toBeNull();
    openGameEnd();
    expect(screen.getByRole('link', { name: 'Open the full score page' })).toHaveAttribute('href', '/score/7-wonders');
  });

  it('has no Game end tab, where the link would be, on a game that has no score calculator', () => {
    renderAt('/rules/codenames');
    fireEvent.click(screen.getByText('Rule Helper', { selector: 'button' }));
    expect(screen.queryByRole('button', { name: 'Game end' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open the full score page' })).toBeNull();
  });

  it('puts no Rule Helper button in the header, but in the rulebook’s bar', () => {
    renderAt('/rules/7-wonders');
    const header = screen.getByRole('banner');
    expect(within(header).queryByRole('button', { name: 'Rule Helper' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toBeInTheDocument();
  });

  it('puts the tutorial under the Rule Helper tabs for a game with no How to play card, and not in the header', () => {
    renderAt('/rules/7-wonders');
    const header = screen.getByRole('banner');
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
    expect(screen.getByRole('link', { name: 'Open the full score page' })).toHaveAttribute('href', pad);
  });

  it("links no pad from a deck's game that has none", () => {
    renderAt('/rules/card-deck/spoons');
    expect(screen.queryByRole('link', { name: 'Open the full score page' })).toBeNull();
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
      fireEvent.click(games[3]);
      expect(await screen.findByLabelText(/ rules$/, { selector: 'section' })).toHaveAttribute(
        'data-src',
        '/rules/hogwarts-battle.game-4.pdf',
      );
    });

    it('turns to the Monster Box with the header pager', async () => {
      renderAt('/rules/hogwarts-battle');
      openSetup();
      fireEvent.click(buttonsIn(screen.getByLabelText('Versions', { selector: '[role="group"]' }), /./)[1]);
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
      expect(chips[0].closest('a')).toHaveTextContent(/^Daybreak/);
    });

    it('keeps the rulebook’s bar and its Rule Helper button when the reader fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      reader.broken = 'vampire';
      renderAt('/rules/one-night-werewolf/vampire');
      // Without the reader, which would show the links in a section of its own.
      await waitFor(() => expect(screen.queryByRole('region', { name: /rules$/ })).toBeNull());
      expect(screen.getByRole('button', { name: 'Rule Helper' }).closest('.pdf-search')).not.toBeNull();
      reader.broken = null;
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
      const fetchMock = vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response));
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
      const fetchMock = vi.fn(() => Promise.resolve({ ok: false, status: 500 } as Response));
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
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            body: {
              getReader: () => ({
                read: () => Promise.resolve(read ? { done: true } : ((read = true), { done: false, value: answer })),
              }),
            },
          } as unknown as Response),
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
        vi.fn(() =>
          Promise.resolve({
            ok: true,
            body: {
              getReader: () => ({
                read: () => Promise.resolve(read ? { done: true } : ((read = true), { done: false, value: answer })),
              }),
            },
          } as unknown as Response),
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
    subgames: [daybreak, { ...vampire, kind, rulesLabel: label }],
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
    expect(screen.getByText(`${own ?? vampire.name} p.1`)).toBeInTheDocument();
  });

  it('does not offer them on another add-on’s own tab', () => {
    const own = card(`night.${daybreak.slug}`, [1, 2], 'Deal the daybreak cards');
    expect(counts(`/rules/night/${daybreak.slug}`, [own, base, more])).toEqual(['1', '2']);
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
    expect(tabs()).toEqual(['Setup', 'How to play', 'Campaign', 'Ask AI']);
  });

  it('draws the campaign in that tab', async () => {
    asOwner();
    renderAt('/rules/hogwarts-battle', false);
    await act(async () => {});
    openHelper();
    // act shows the lazy tab at once, where waiting for it sits out React's 300 ms hold on a fallback.
    await act(() =>
      Promise.resolve(press(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }), 'Campaign')),
    );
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

  it('holds its tab while the session is asked', () => {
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
  fireEvent.click(screen.getAllByRole('link', { name: /p\./ })[0]);
  expect(router.state.location.pathname).toBe('/rules/catan');
});
