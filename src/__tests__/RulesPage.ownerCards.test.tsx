// Games whose cards are the owner's (split from RulesPage.test.tsx).
import { openGameEnd, openSetup } from './helpers/ruleHelper';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, type Location } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { buttonIn, press } from './helpers/buttons';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { readCards } from '../data/gameCards';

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

/** A scoring rule, its one source a line of the rulebook. */
const countRule = (id: string, text: string, counts: number[] | null) => ({
  id,
  text,
  counts,
  outcome: null,
  sources: [{ book: 1, page: 2, quote: 'The player with the most points wins' }],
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
    {
      scoring = true,
      extra = [],
      setupLines,
      path = `/rules/${bare.slug}`,
      game = bare,
    }: {
      scoring?: boolean;
      extra?: { kind: string; body: string }[];
      setupLines?: ReturnType<typeof setupLine>[] | null;
      path?: string;
      game?: typeof bare;
    } = {},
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

  // The first render in a file compiles the page's code, which no one test should be timed with.
  beforeAll(() => {
    renderBare().unmount();
    localStorage.clear();
  });

  /** A page with a scoring card whose two rules are for 2 and for 3 players, and these setup lines. */
  const renderCountScoring = (lines: ReturnType<typeof setupLine>[]) => {
    const scoring = {
      kind: 'scoring',
      body: JSON.stringify({ rules: [countRule('a', 'Two score.', [2]), countRule('b', 'Three score.', [3])] }),
    };
    return renderBare(undefined, { scoring: false, extra: [scoring], setupLines: lines });
  };
  const scoringRules = () => within(screen.getByRole('region', { name: 'Scoring rules' }));

  it('shows the Scoring Rules for the count picked on the Setup card', () => {
    renderCountScoring([setupLine('s2', [2]), setupLine('s3', [3])]);
    openSetup();
    fireEvent.click(within(screen.getByRole('region', { name: /^Setup for/ })).getByRole('button', { name: '2' }));
    openGameEnd();
    expect(scoringRules().getByText(/Two score/)).toBeInTheDocument();
    expect(scoringRules().queryByText(/Three score/)).toBeNull();
  });

  it('shows every Scoring Rule until a count is picked, where only Game end asks one', () => {
    // A setup card that reads the same at every count asks for none, so Game end does.
    renderCountScoring([setupLine('a', null)]);
    openGameEnd();
    expect(scoringRules().getByText(/For 2 players: Two score/)).toBeInTheDocument();
    expect(scoringRules().getByText(/For 3 players: Three score/)).toBeInTheDocument();
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' }));
    expect(screen.queryByText('How many are playing?')).toBeNull();
    expect(scoringRules().getByText('Three score.')).toBeInTheDocument();
    expect(scoringRules().queryByText(/Two score/)).toBeNull();
  });

  const countRules = (...rules: ReturnType<typeof countRule>[]) => ({
    kind: 'scoring',
    body: JSON.stringify({ rules }),
  });
  const chip = (n: number) => buttonIn(screen.getByLabelText('Players', { selector: '[role="group"]' }), String(n));

  it('forgets a count picked on Game end once the Setup card’s own changes, so it never comes back', () => {
    const rules = countRules(countRule('a', 'Two score.', [2]), countRule('b', 'Three score.', [3]));
    renderBare(undefined, { scoring: false, extra: [rules], setupLines: [setupLine('s2', [2]), setupLine('s3', [3])] });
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
    renderBare(undefined, { scoring: false, extra: [rules], setupLines: [setupLine('a', null)] });
    openGameEnd();
    fireEvent.click(chip(3));
    fireEvent.click(screen.getByRole('button', { name: /^Next: / }));
    openGameEnd();
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
    expect(chip(3)).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the Game end tab and its picker where no rule is for the count picked', () => {
    renderBare(undefined, {
      scoring: false,
      extra: [countRules(countRule('a', 'Two score.', [2]))],
      setupLines: [setupLine('a', null)],
    });
    openGameEnd();
    fireEvent.click(chip(3));
    expect(chip(3)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/Two score/)).toBeNull();
  });

  it('offers the counts the game seats where it has no setup card', () => {
    const rules = countRules(countRule('a', 'Most points.', null), countRule('b', 'Three score.', [3]));
    renderBare(undefined, {
      scoring: false,
      extra: [rules],
      setupLines: null,
      path: `/rules/${bare.slug}`,
      game: { ...bare, min: 2, max: 4 },
    });
    openGameEnd();
    expect(
      within(screen.getByRole('group', { name: 'Players' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['2', '3', '4']);
  });

  it('asks no count on Game end where every count reads the same rules', () => {
    renderBare(undefined, { scoring: true, extra: [], setupLines: null });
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
    renderBare(undefined, { scoring: false });
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(screen.queryByRole('button', { name: 'Game end' })).not.toBeInTheDocument();
  });

  const coop = { ...bare, kw: ['cooperative' as const] };

  it('tells a visitor no points are kept in a co-op with no calculator, as the first of the Scoring Rules', () => {
    renderBare(
      { type: 'none', why: 'A co-op: you win or lose together.', sources: [] },
      { scoring: true, extra: [], setupLines: undefined, path: undefined, game: coop },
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
    renderBare(none, { scoring: false });
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    expect(screen.queryByRole('button', { name: 'Game end' })).not.toBeInTheDocument();
  });

  it('asks for a calculator a co-op still needs, and never says it keeps no points', () => {
    renderBare(
      { type: 'needs-custom', reason: 'Draws a track.', sources: [] },
      { scoring: false, extra: [], setupLines: undefined, path: undefined, game: coop },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    fireEvent.click(screen.getByRole('button', { name: 'Game end' }));
    expect(screen.getByRole('link', { name: /Open issue/ })).toBeInTheDocument();
    expect(screen.queryByText(/No points are kept/)).toBeNull();
  });

  it('has a Game end tab for a co-op’s calculator note even when no rule line is its own', () => {
    renderBare(
      { type: 'none', why: 'A co-op.', sources: [] },
      { scoring: false, extra: [], setupLines: undefined, path: undefined, game: coop },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Rule Helper' })).getByRole('button', { name: 'Game end' }),
    );
    expect(screen.getByText('No points are kept. You win or lose together.')).toBeInTheDocument();
  });

  it('opens the Rule Helper shut, though the card’s steps differ by count', () => {
    renderBare(undefined, { scoring: true, extra: [], setupLines: [setupLine('a', [2])] });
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
      renderBare(undefined, { scoring: true, extra: [], setupLines: null });
      expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'false');
    });

    it('opens on Setup, the first tab, when the card is opened, even with a How to play card', () => {
      renderBare(undefined, { scoring: true, extra: howto });
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      expect(pressed()).toEqual(['Setup']);
    });

    it('folds a finished setup into a Setup done card whose button goes to How to play', () => {
      window.localStorage.clear();
      renderBare(undefined, { scoring: true, extra: howto, setupLines: [setupLine('a', null)] });
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
      const done = screen.getByRole('group', { name: 'Setup done' });
      expect(screen.getByRole('button', { name: 'Setup' }).querySelector('svg')).not.toBeNull();
      fireEvent.click(within(done).getByRole('button', { name: 'Go to How to play' }));
      expect(pressed()).toEqual(['How to play']);
      window.localStorage.clear();
    });

    it('falls back to a tab the rulebook on screen has when the one picked is not on it', async () => {
      renderBare(undefined, { scoring: true, extra: howto });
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
    const { unmount } = renderBare(undefined, { scoring: true, extra: howto });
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
    const { unmount } = renderBare(undefined, {
      scoring: true,
      extra: howto,
      setupLines: undefined,
      path: undefined,
      game: { ...bare, yt: undefined } as never,
    });
    expect(screen.queryByRole('link', { name: /Tutorial/ })).toBeNull();
    unmount();
    renderBare(undefined, {
      scoring: true,
      extra: [],
      setupLines: undefined,
      path: undefined,
      game: { ...bare, yt: undefined } as never,
    });
    expect(screen.queryByRole('link', { name: /Tutorial/ })).toBeNull();
  });

  it('opens a cited rulebook page from Game end in the reader, with the line’s words marked', async () => {
    renderBare(undefined);
    openGameEnd();
    const rules = within(screen.getByRole('region', { name: 'Scoring rules' }));
    fireEvent.click(rules.getAllByRole('link')[0]);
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
    expect(fireEvent.click(rules.getAllByRole('link')[0])).toBe(false);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.location.search).toBe('?page=2');
    expect(router.state.location.pathname).toBe(`/rules/${bare.slug}`);
    expect(router.state.preventScrollReset).toBe(true);
  });

  it('keeps a Game end citation on the rulebook the card is shown on', () => {
    const sub = bare.subgames![0].slug;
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
    fireEvent.click(rules.getAllByRole('link')[0]);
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

    it('offers a way back after a page ref is tapped, and takes it once', () => {
      const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
      renderBare(undefined, { extra: howto(hline('a', 'Draw a card.', null)) });
      openHelper();
      expect(screen.queryByRole('button', { name: /^Back to where you were/ })).not.toBeInTheDocument();
      vi.spyOn(window, 'scrollY', 'get').mockReturnValue(420);
      fireEvent.click(card().getByRole('link', { name: /p\.2/ }));
      fireEvent.click(screen.getByRole('button', { name: /^Back to where you were/ }));
      expect(scroll).toHaveBeenCalledWith({ top: 420, behavior: 'smooth' });
      expect(screen.queryByRole('button', { name: /^Back to where you were/ })).not.toBeInTheDocument();
    });

    it('scrolls without easing and hands the ref the focus, under reduced motion', () => {
      stubMatchMedia(true);
      const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
      renderBare(undefined, { extra: howto(hline('a', 'Draw a card.', null)) });
      openHelper();
      vi.spyOn(window, 'scrollY', 'get').mockReturnValue(130);
      const ref = card().getByRole('link', { name: /p\.2/ });
      fireEvent.click(ref);
      fireEvent.click(screen.getByRole('button', { name: /^Back to where you were/ }));
      expect(scroll).toHaveBeenCalledWith({ top: 130, behavior: 'instant' });
      expect(ref).toHaveFocus();
      vi.unstubAllGlobals();
    });

    it('hands the focus back to the ref that was tapped, not another on the same page', () => {
      vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
      renderBare(undefined, { extra: howto(hline('a', 'Draw a card.', null), hline('b', 'Play a card.', null)) });
      openHelper();
      const refs = card().getAllByRole('link', { name: /p\.2/ });
      expect(refs).toHaveLength(2);
      fireEvent.click(refs[1]);
      fireEvent.click(screen.getByRole('button', { name: /^Back to where you were/ }));
      expect(refs[1]).toHaveFocus();
    });

    it('gives a line no chip for a source in a book the page does not hold', () => {
      const far = { ...hline('a', 'Draw a card.', null), sources: [{ book: 9, page: 7, quote: 'Draw a card' }] };
      renderBare(undefined, { scoring: true, extra: howto(far) });
      openHelper();
      expect(card().getByText('Draw a card.')).toBeInTheDocument();
      expect(card().queryByText(/p\.7/)).not.toBeInTheDocument();
    });

    it('opens on the card on the game’s own rulebook, and not on another of its tabs', () => {
      const { unmount } = renderBare(undefined, { scoring: true, extra: howto(hline('a', 'Draw a card.', null)) });
      openHelper();
      expect(card().getByText('Draw a card.')).toBeInTheDocument();
      unmount();
      renderBare(undefined, {
        scoring: true,
        extra: howto(hline('a', 'Draw a card.', null)),
        setupLines: undefined,
        path: `/rules/${bare.slug}/cities-and-knights`,
      });
      fireEvent.click(screen.getByRole('button', { name: 'Rule Helper' }));
      expect(screen.queryByRole('button', { name: 'How to play' })).toBeNull();
      expect(screen.queryByText('Draw a card.')).toBeNull();
    });

    it('has no players row or level switch when no line is for a count or a level', () => {
      renderBare(undefined, { scoring: true, extra: howto(hline('a', 'Draw a card.', null)) });
      openHelper();
      expect(card().queryByRole('group', { name: 'Players' })).toBeNull();
      expect(card().queryByRole('group', { name: 'How to play for' })).toBeNull();
    });

    it('keeps a count picked on the card even where the setup card ignores the count, and even one it lacks', () => {
      renderBare(undefined, {
        scoring: true,
        extra: howto(hline('a', 'Two draw.', [2]), hline('b', 'Five draw.', [5])),
      });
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
      renderBare(undefined, {
        scoring: true,
        extra: howto(hline('a', 'Two draw.', [2]), hline('b', 'Three draw.', [3])),
        setupLines: [setupLine('s2', [2]), setupLine('s3', [3])],
      });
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
      renderBare(undefined, {
        scoring: true,
        extra: howto(hline('a', 'Always.', null), hline('b', 'Ten draw.', [10, 4]), hline('c', 'Two draw.', [2])),
        setupLines: null,
      });
      openHelper();
      const players = within(card().getByRole('group', { name: 'Players' }));
      expect(players.getAllByRole('button').map((b) => b.textContent)).toEqual(['2', '4', '10']);
      fireEvent.click(players.getByRole('button', { name: '10' }));
      expect(card().getByText('Ten draw.')).toBeInTheDocument();
      expect(card().getByText('Always.')).toBeInTheDocument();
    });

    it('orders the counts of the setup card and of its lines together', () => {
      renderBare(undefined, { scoring: true, extra: howto(hline('a', 'Ten draw.', [10, 4])) });
      openHelper();
      const players = within(card().getByRole('group', { name: 'Players' }));
      expect(players.getAllByRole('button').map((b) => b.textContent)).toEqual(['2', '3', '4', '10']);
    });

    it('with no setup card, has a level switch when only some lines are for a level', () => {
      renderBare(undefined, {
        scoring: true,
        extra: howto(hline('a', 'Always.', null), hline('b', 'Extras.', null, 'experienced')),
        setupLines: null,
      });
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
      renderBare(undefined, {
        scoring: true,
        extra: howto(hline('a', 'Skip the extras.', null, 'new'), hline('b', 'Use the extras.', null, 'experienced')),
      });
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

  it('goes back to the rulebook a ref was tapped in, when the ref opened another', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(310);
    open(`catan.${part}`);
    openSetup();
    const ref = () => screen.getByText('p.4').closest('a')!;
    const href = ref().getAttribute('href');
    fireEvent.click(ref());
    scroll.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: /^Back to where you were/ }));
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ top: 310, behavior: 'smooth' }));
    expect(document.activeElement).toHaveAttribute('href', href);
    expect(screen.queryByRole('button', { name: /^Back to where you were/ })).not.toBeInTheDocument();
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
  const extended = { ...werewolf, subgames: [daybreak, { ...vampire, kind: 'extension' as const }] };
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
    expect(screen.getByText(`${vampire.rulesLabel ?? vampire.name} p.2`).closest('a')).toHaveAttribute(
      'href',
      `${vampire.rules}#page=2`,
    );
    expect(screen.getByText('p.4').closest('a')).toHaveAttribute('href', `${werewolf.rules}#page=4`);
  });

  it('shows the card kept for an expansion with a rulebook of its own, though none is written in code for it', () => {
    open('/rules/night/vampire', 'night.vampire', [werewolf]);
    expect(screen.getByRole('checkbox', { name: /Use the frame pieces/ })).toBeInTheDocument();
    // Its own book's chip names the expansion, as an extension's does.
    expect(screen.getByText(`${vampire.rulesLabel ?? vampire.name} p.2`)).toBeInTheDocument();
  });

  it('leaves the chip of a game inside that is no add-on untagged, its own book still the one it opens', () => {
    const alone = { ...werewolf, subgames: [daybreak, { ...vampire, kind: 'card-game' as const }] };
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
