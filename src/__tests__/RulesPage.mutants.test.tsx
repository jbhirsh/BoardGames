import { openSetup } from './helpers/ruleHelper';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { RouterProvider, createMemoryRouter, type InitialEntry } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { FROM_LIST } from '../utils/fromList';
import { headerActionsClass } from '../components/sharedClasses';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF, COMING_SOON } from './helpers/collection';
import type { Game } from '../data/types';
import { readCards } from '../data/gameCards';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';

// pdf.js needs a real browser; PdfReader.test.tsx covers the reader itself.
vi.mock('../components/PdfReader', () => ({
  default: ({ src, title, middle }: { src: string; title: string; middle?: import('react').ReactNode }) => (
    <section aria-label={title} data-src={src}>
      {middle}
    </section>
  ),
}));

/** A How to play card for a game, so the Rule Helper is there. */
const howtoCard = (slug: string) =>
  readCards([
    ...SETUP_CARDS,
    {
      gameId: slug,
      kind: 'howto',
      body: JSON.stringify({
        lines: [{ id: 'a', section: 'turn', text: 'Draw.', counts: null, level: null, sources: [] }],
      }),
    },
  ]);

function renderRules(
  entry: InitialEntry,
  collection: Game[] = SHELF,
  comingSoon?: Game[],
  cards?: ReturnType<typeof readCards>,
) {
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
      { path: '*', element: null },
    ],
    { initialEntries: [entry] },
  );
  const view = render(
    <CollectionFixture collection={collection} {...(comingSoon ? { comingSoon } : {})} {...(cards ? { cards } : {})}>
      <RouterProvider router={router} />
    </CollectionFixture>,
  );
  return { router, ...view };
}

const pop = () => screen.queryByLabelText('How many are playing?', { selector: '[role="dialog"]' });
const saveCount = (key: string, players: number) =>
  localStorage.setItem(`gameroom:players:${key}`, JSON.stringify({ players, part: null }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

/** The Card Deck holding two of its games. */
const SMALL_DECK = SHELF.filter((g) => g.slug === 'card-deck').map((g) => ({
  ...g,
  subgames: g.subgames!.filter((s) => s.slug === 'golf' || s.slug === 'hearts'),
}));

const stateOf = (l: { state: unknown }) => l.state;

// The smallest page comes first, as a file's first draw is several times slower.
describe('RulesPage, a game with one group of rulebooks', () => {
  it('has no pager to turn between groups', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    const one: Game = {
      ...azul,
      slug: 'azul-one-group',
      moreRules: [{ slug: 'extra', label: 'Extra', pdf: '/rules/azul-one-group.extra.pdf' }],
    };
    renderRules('/rules/azul-one-group', [one]);
    expect(screen.queryByRole('group', { name: 'Versions' })).toBeNull();
  });
});

describe('RulesPage, a game inside the deck', () => {
  it('asks no count of a game whose setup is the same at every count', () => {
    // Only the games these tests open: the page draws a tab for each game in the deck.
    renderRules('/rules/card-deck/golf', SMALL_DECK);
    expect(pop()).toBeNull();
    openSetup();
    const card = screen.getByLabelText('Setup for Card Deck', { selector: 'section' });
    expect(within(card).queryByLabelText('Players', { selector: '[role="group"]' })).toBeNull();
    expect(within(card).getAllByRole('checkbox').length).toBeGreaterThan(0);
  });

  it('shows the count row for a game whose setup changes with it', () => {
    saveCount('card-deck.hearts', 4);
    renderRules('/rules/card-deck/hearts');
    expect(pop()).toBeNull();
    openSetup();
    expect(
      within(screen.getByRole('region', { name: 'Setup for Card Deck' })).getByRole('group', { name: 'Players' }),
    ).toBeInTheDocument();
  });

  it('asks again for each game, since each game starts its page afresh', async () => {
    const { router } = renderRules('/rules/card-deck/hearts');
    expect(pop()).not.toBeNull();
    fireEvent.keyDown(pop()!, { key: 'Escape' });
    expect(pop()).toBeNull();
    await router.navigate('/rules/card-deck/crazy-eights');
    expect(await screen.findByRole('heading', { level: 1, name: 'Crazy Eights' })).toBeInTheDocument();
    expect(pop()).not.toBeNull();
  });

  it('stays closed once closed unchosen; Setup’s own counts still choose', () => {
    renderRules('/rules/card-deck/hearts');
    fireEvent.keyDown(pop()!, { key: 'Escape' });
    expect(pop()).toBeNull();
    openSetup();
    const counts = within(screen.getByRole('group', { name: 'Players' }));
    expect(counts.getAllByRole('button').map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'false',
    ]);
    fireEvent.click(counts.getByRole('button', { name: '4' }));
    expect(counts.getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
    expect(pop()).toBeNull();
  });

  it.each([
    [3, true],
    [5, true],
    [4, true],
    [2, false],
    [6, false],
  ])('takes a saved count only inside the range the game seats, ends included: %i', (count, shown) => {
    saveCount('card-deck.hearts', count);
    renderRules('/rules/card-deck/hearts');
    openSetup();
    const chips = [
      ...within(screen.getByRole('region', { name: 'Setup for Card Deck' }))
        .getByRole('group', { name: 'Players' })
        .querySelectorAll('button'),
    ];
    expect(chips.map((b) => b.textContent)).toEqual(['3', '4', '5']);
    const pressed = chips.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
    expect(pressed).toEqual(shown ? [`${count}`] : []);
    if (shown) expect(pop()).toBeNull();
    else expect(pop()).not.toBeNull();
  });

  it('changes the count from the same row of counts any setup card has', () => {
    saveCount('card-deck.hearts', 4);
    renderRules('/rules/card-deck/hearts');
    expect(pop()).toBeNull();
    openSetup();
    const counts = within(screen.getByRole('group', { name: 'Players' }));
    expect(counts.getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(counts.getByRole('button', { name: '5' }));
    expect(counts.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true');
    expect(counts.getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'false');
    expect(pop()).toBeNull();
  });

  it('sets up for the count it was saved with, never for a count to choose again', () => {
    saveCount('card-deck.hearts', 4);
    renderRules('/rules/card-deck/hearts');
    openSetup();
    expect(screen.queryByText('How many are playing?')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '4' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sets up for its own count, so the steps change with it', () => {
    const steps = (count: number) => {
      saveCount('card-deck.hearts', count);
      const { unmount } = renderRules('/rules/card-deck/hearts');
      openSetup();
      const text = screen.getByRole('region', { name: 'Setup for Card Deck' }).textContent;
      unmount();
      return text;
    };
    expect(steps(3)).not.toBe(steps(5));
    expect(steps(3)).not.toBe('');
  });

  it('draws the game’s own art, players and name in its header', () => {
    saveCount('card-deck.hearts', 4);
    renderRules('/rules/card-deck/hearts');
    expect(screen.getByRole('img', { name: 'Hearts box art' })).toBeInTheDocument();
    const header = document.querySelector('header') as HTMLElement;
    expect(within(header).getByText('3–5')).toBeInTheDocument();
    expect(within(header).getByText('30 min')).toBeInTheDocument();
  });
});

describe('RulesPage, a game with versions', () => {
  it('has no count to ask for on a version’s own page, which is no deck game', () => {
    renderRules('/rules/catan/cities-and-knights');
    expect(pop()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Change: / })).toBeNull();
  });

  it('keeps the base game’s title, tutorial and setup on an extension of it', () => {
    renderRules('/rules/catan/5-6-player-extension');
    expect(screen.getByRole('heading', { level: 1, name: 'Catan' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Tutorial/ })[0]).toHaveAttribute(
      'href',
      expect.stringContaining('Settlers'),
    );
    openSetup();
    expect(screen.getByRole('region', { name: /^Setup for / })).toBeInTheDocument();
  });

  it('shows the facts of the version it is turned to', () => {
    renderRules('/rules/catan/cities-and-knights');
    const header = document.querySelector('header') as HTMLElement;
    expect(within(header).getByText('3–4')).toBeInTheDocument();
    expect(within(header).queryByText('3–6')).toBeNull();
  });

  it('pages between versions in place, keeping the way back, with the pager', () => {
    const { router } = renderRules({ pathname: '/rules/catan', state: FROM_LIST });
    const dots = within(screen.getByRole('group', { name: 'Versions' }));
    fireEvent.click(dots.getByRole('button', { name: 'Cities & Knights' }));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.pathname).toBe('/rules/catan/cities-and-knights');
    expect(stateOf(router.state.location)).toEqual(FROM_LIST);
    expect(router.state.navigation.state).toBe('idle');
  });

  it('gives a version with no setup card of its own no setup, not the base game’s', () => {
    const ttr = SHELF.find((g) => g.slug === 'ticket-to-ride')!;
    const bare: Game = {
      ...ttr,
      subgames: ttr.subgames?.map((s) => ({ ...s, slug: 'europe-plain' })),
    };
    renderRules('/rules/ticket-to-ride/europe-plain', [bare]);
    expect(screen.getByRole('heading', { level: 1, name: 'Europe' })).toBeInTheDocument();
    // Its only card is the score pad's button, under Game end: no Setup tab of the base game's.
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(screen.queryByRole('button', { name: 'Setup' })).toBeNull();
  });
});

describe('RulesPage, a game on box after box', () => {
  it('names each page of the header pager, and turns in place with the way back kept', () => {
    const { router } = renderRules({ pathname: '/rules/hogwarts-battle', state: FROM_LIST });
    const dots = within(screen.getByRole('group', { name: 'Versions' })).getAllByRole('button');
    const labels = dots.map((d) => d.getAttribute('aria-label'));
    expect(labels[0]).toBe('Hogwarts Battle');
    expect(labels[1]).not.toBe('Hogwarts Battle');
    fireEvent.click(dots[1]);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(stateOf(router.state.location)).toEqual(FROM_LIST);
    expect(router.state.location.pathname).not.toBe('/rules/hogwarts-battle');
  });

  it('switches game from the setup card in place, with the way back kept', () => {
    const { router } = renderRules({ pathname: '/rules/hogwarts-battle', state: FROM_LIST });
    openSetup();
    const games = within(screen.getByRole('group', { name: 'Which game are you playing?' }));
    fireEvent.click(games.getAllByRole('button')[3]);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.pathname).toBe('/rules/hogwarts-battle/game-4');
    expect(stateOf(router.state.location)).toEqual(FROM_LIST);
  });

  it('keeps the setup card on a game’s own page though its tab has no card of its own', () => {
    renderRules('/rules/hogwarts-battle/game-4');
    openSetup();
    expect(screen.getByRole('region', { name: /^Setup for / })).toBeInTheDocument();
  });

  it('sends a tab it does not have to the game’s own rulebook', () => {
    const { router } = renderRules('/rules/hogwarts-battle/not-a-box');
    expect(router.state.location.pathname).toBe('/rules/hogwarts-battle');
  });
});

describe('RulesPage, pages with no rulebook', () => {
  it('says there is no rulebook yet for a game not on its way', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    const bare: Game = { ...azul };
    delete bare.rules;
    delete bare.moreRules;
    delete bare.subgames;
    renderRules('/rules/azul', [bare]);
    expect(screen.getByText('No rulebook yet')).toBeInTheDocument();
    expect(screen.queryByText(/It will be here once we do\.$/)).not.toBeNull();
  });

  it('draws no arrival calendar in the header, for a game on its way or an owned one', () => {
    const soon = COMING_SOON.find((g) => g.rules)!;
    renderRules(`/rules/${soon.slug}`, [], COMING_SOON);
    expect(screen.getByRole('heading', { name: soon.name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /: arriving/ })).toBeNull();
    cleanup();
    renderRules('/rules/azul');
    expect(screen.queryByRole('button', { name: /: arriving/ })).toBeNull();
  });
});

describe('RulesPage, the header’s buttons', () => {
  it.each(['bananagrams', 'catan', 'dominion', 'analyze-me', '7-wonders'])(
    'lays out the controls it draws, for %s',
    (slug) => {
      renderRules(`/rules/${slug}`);
      const actions = screen.getByRole('banner').querySelector('[class*="*:justify-center"]');
      if (actions) expect(actions.className).toBe(headerActionsClass(actions.children.length));
      else
        expect(
          within(screen.getByRole('banner')).queryByRole('button', { name: /Pick a player|timer|Word Checker/ }),
        ).toBeNull();
    },
  );

  it('sizes the buttons row to the controls a game draws, and switches to a grid past two', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    // No game draws three, so lend the word checker's a turn length, for a timer.
    const lent = readCards(
      SETUP_CARDS.map((c) =>
        c.gameId === 'bananagrams' ? { ...c, body: JSON.stringify({ ...JSON.parse(c.body), turnSeconds: 60 }) } : c,
      ),
    );
    const counts: Record<string, number> = {};
    for (const slug of ['azul-pick', 'bananagrams', 'catan', 'taboo']) {
      const g: Game = SHELF.find((x) => x.slug === slug) ?? { ...azul, slug };
      const cards = slug === 'bananagrams' ? lent : howtoCard(slug);
      renderRules(`/rules/${slug}`, [g], undefined, cards);
      const row = document.querySelector<HTMLElement>('[class*="*:justify-center"]');
      counts[slug] = row?.children.length ?? 0;
      if (row) expect(row.className, slug).toBe(headerActionsClass(row.children.length));
      cleanup();
    }
    // Picker, checker and helper make three too, with only a How to play card.
    const howtoOnly = readCards([
      {
        gameId: 'bananagrams',
        kind: 'howto',
        body: JSON.stringify({
          lines: [{ id: 'a', section: 'turn', text: 'Draw.', counts: null, level: null, sources: [] }],
        }),
      },
    ]);
    renderRules('/rules/bananagrams', [SHELF.find((g) => g.slug === 'bananagrams')!], undefined, howtoOnly);
    const row = document.querySelector<HTMLElement>('[class*="*:justify-center"]');
    expect(row?.children).toHaveLength(2);
    expect(row?.className).toBe(headerActionsClass(2));
    // Cases: picker; checker, timer; none; timer.
    expect(counts).toEqual({ 'azul-pick': 1, bananagrams: 2, catan: 0, taboo: 1 });
  });

  it('offers Pick a player in the header only to a game with neither a setup card nor a fixed first player', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    const plain: Game = { ...azul, slug: 'azul-plain' };
    renderRules('/rules/azul-plain', [plain]);
    expect(screen.getByRole('link', { name: /Pick a player/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rule helper/i })).toBeNull();
    cleanup();
    renderRules('/rules/azul');
    expect(screen.queryByRole('link', { name: /Pick a player/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toBeInTheDocument();
  });

  it('lays out every control a plain game draws, Pick a player included', () => {
    const azul = SHELF.find((g) => g.slug === 'azul')!;
    renderRules('/rules/azul-plain', [{ ...azul, slug: 'azul-plain' }]);
    const actions = screen.getByRole('link', { name: /Pick a player/ }).parentElement as HTMLElement;
    expect(actions.className).toBe(headerActionsClass(actions.children.length));
  });

  it('gives the Setup button the focus a closing picker leaves, and takes nothing from a control that has it', () => {
    renderRules('/rules/azul');
    openSetup();
    const helper = screen.getByRole('button', { name: 'Close Rule Helper' });
    helper.focus();
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '4' }));
    expect(helper).toHaveFocus();
  });

  it('opens the Rule Helper on its tabs, and closes it again', () => {
    renderRules('/rules/azul');
    expect(screen.queryByRole('group', { name: 'Rule Helper' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('group', { name: 'Rule Helper' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Rule Helper' }));
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group', { name: 'Rule Helper' })).toBeNull();
  });
});

describe('RulesPage, the way back kept across a version', () => {
  const toCitiesAndKnights = () => {
    const dots = within(screen.getByLabelText('Versions', { selector: '[role="group"]' }));
    fireEvent.click(dots.getByRole('button', { name: 'Cities & Knights' }));
  };

  it('keeps the tool page the rules were opened from', () => {
    const { router } = renderRules({ pathname: '/rules/catan', state: { backTo: '/score/catan' } });
    toCitiesAndKnights();
    expect(router.state.location.pathname).toBe('/rules/catan/cities-and-knights');
    expect(stateOf(router.state.location)).toEqual({ backTo: '/score/catan' });
  });

  it('carries no way back when the page was reached without one', () => {
    const { router } = renderRules('/rules/catan');
    toCitiesAndKnights();
    expect(router.state.location.pathname).toBe('/rules/catan/cities-and-knights');
    expect(stateOf(router.state.location)).toBeNull();
  });
});

describe('RulesPage, the rules chat names what it is reading', () => {
  const greeting = (url: string) => {
    renderRules(url);
    fireEvent.click(screen.getAllByRole('button', { name: 'Ask AI' })[0]);
    return screen.getByText(/^Hi! Ask me anything about the rules for /).textContent;
  };

  it('names a game inside the deck by its own name, not the deck’s', () => {
    expect(greeting('/rules/card-deck/hearts')).toBe('Hi! Ask me anything about the rules for Hearts.');
  });

  it('names a version by its own label', () => {
    expect(greeting('/rules/catan/cities-and-knights')).toBe(
      'Hi! Ask me anything about the rules for Cities & Knights.',
    );
  });

  it('names a game with no version open by its own name', () => {
    expect(greeting('/rules/catan')).toBe('Hi! Ask me anything about the rules for Catan.');
  });
});

describe('RulesPage, who starts in a deck game’s setup', () => {
  const pickLinks = (game: string) => {
    saveCount(`card-deck.${game}`, 4);
    renderRules(`/rules/card-deck/${game}`);
    openSetup();
    return screen.queryAllByRole('link', { name: 'Pick a player' });
  };

  it('offers Pick a player where the rulebook names no leader, and not where it does', () => {
    expect(pickLinks('go-fish')).toHaveLength(1);
    cleanup();
    for (const game of ['euchre', 'hearts', 'spades']) {
      expect(pickLinks(game), game).toHaveLength(0);
      cleanup();
    }
  });
});
