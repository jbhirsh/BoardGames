import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { act, cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { buttonIn, press } from './helpers/buttons';
import { SHELF } from './helpers/collection';
import { choice, kingdomCard, kingdomCards, onlyChosen } from './helpers/kingdom';
import { FIRST_GAME } from '../utils/kingdomCards';
import { TABBED } from './helpers/tabbed';
import type { Game } from '../data/types';
import { CollectionFixture } from './helpers/GamesFixture';
import { readCards } from '../data/gameCards';
import { SETUP_CARDS } from '../../test-fixtures/setupCards';
import type { GamesData } from '../context/gamesContextValue';
import { stubGraphql } from './helpers/graphqlFetch';

// A pdf.js stand-in (PdfReader.test.tsx covers the reader): records
// requests, fails on cue.
const reader = vi.hoisted(() => ({ fails: false }));
vi.mock('../components/PdfReader', async () => {
  const { useEffect } = await import('react');
  return {
    default: function PdfReader({
      src,
      jump,
      onFail,
      middle,
    }: {
      src: string;
      jump?: { page: number; quote?: string };
      onFail?: (src: string) => void;
      middle?: import('react').ReactNode;
    }) {
      useEffect(() => {
        if (reader.fails) onFail?.(src);
      }, [onFail, src]);
      return (
        <section aria-label="reader" data-src={src} data-page={jump?.page} data-quote={jump?.quote}>
          {middle}
        </section>
      );
    },
  };
});

// Loaded before the tests, as the first to open each would pay for its import.
beforeAll(() => Promise.all([import('../components/HelperPicker'), import('../components/GamePicker')]));

afterEach(() => {
  reader.fails = false;
  window.localStorage.clear();
});

/** The rules page at `path` in a memory router, as the app routes it with the filter's store around. */
function renderRules(path: string, collection: Game[] = TABBED, over: Partial<GamesData> = {}) {
  // FilterProvider needs the router's context, so it sits inside the route.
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
    { initialEntries: [path] },
  );
  render(
    <CollectionFixture collection={collection} {...over}>
      <RouterProvider router={router} />
    </CollectionFixture>,
  );
  return router;
}

/** The Rule Helper's Setup tab, opening the card first if closed. */
const setupButton = () => {
  // By its words: naming every button on the page takes longer.
  const toggle = screen.queryByText('Rule Helper', { selector: 'button' });
  if (toggle?.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle);
  return buttonIn(screen.getByLabelText('Rule Helper', { selector: '[role="group"]' }), 'Setup');
};
const card = () => screen.getByLabelText(/^Setup for /, { selector: 'section' });
const boxes = () => within(card()).getAllByRole('checkbox');

/** The game's page over the tabbed collection, its data in the state `over` says. */
const tabbedPage = (
  router: Parameters<typeof RouterProvider>[0]['router'],
  over: Partial<Parameters<typeof CollectionFixture>[0]>,
) => (
  <CollectionFixture collection={TABBED} {...over}>
    <RouterProvider router={router} />
  </CollectionFixture>
);

describe('the setup card on the rules page', () => {
  it('is on a game that has one and not on one that has none', () => {
    renderRules('/rules/splendor');
    expect(screen.queryByRole('button', { name: 'Setup' })).toBeNull();
  });

  it('shows the Setup tab only while the Rule Helper is open', () => {
    renderRules('/rules/exploding-kittens?p=4');
    expect(screen.queryByLabelText(/^Setup for /, { selector: 'section' })).toBeNull();
    expect(buttonIn(document, 'Rule Helper')).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(setupButton());
    expect(buttonIn(document, 'Rule Helper')).toHaveAttribute('aria-expanded', 'true');
    expect(card()).toBeInTheDocument();
    press(document, 'Close Rule Helper');
    // Kept, so its place and ticks survive, but not shown.
    expect(card()).not.toBeVisible();
  });

  it('sets up for the filter’s count', () => {
    renderRules('/rules/exploding-kittens?p=4');
    fireEvent.click(setupButton());
    expect(buttonIn(screen.getByLabelText('Players', { selector: '[role="group"]' }), '4')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(boxes().map((b) => b.textContent || b.getAttribute('aria-label'))).toEqual([
      'Take out the 4 Exploding Kittens and set them aside.',
      'Take out the 6 Defuse cards and deal 1 to each player.',
      'Shuffle the deck and deal 7 cards each, so everyone holds 8.',
      'Put 2 of the extra Defuse cards back in the deck.',
      'Put 3 Exploding Kittens back in the deck; the rest leave the game.',
      'Shuffle the deck facedown as the Draw Pile, with room for a discard pile.',
      'Pick a player to go first.',
    ]);
  });

  const switchTo = (name: string) => buttonIn(card(), name);

  it('offers New players or Experienced where the rulebook sets up two ways', () => {
    renderRules('/rules/pandemic?p=3');
    fireEvent.click(setupButton());
    expect(switchTo('New players')).toHaveAttribute('aria-pressed', 'true');
    expect(switchTo('New players')).toHaveClass('bg-surface', 'text-dark');
    expect(switchTo('Experienced')).toHaveAttribute('aria-pressed', 'false');
    expect(switchTo('Experienced')).toHaveClass('text-text3');
    expect(switchTo('Experienced')).not.toHaveClass('bg-surface');
    expect(within(card()).getByRole('checkbox', { name: /4 Epidemic cards/ })).toBeInTheDocument();
    fireEvent.click(switchTo('Experienced'));
    expect(switchTo('Experienced')).toHaveAttribute('aria-pressed', 'true');
    expect(switchTo('Experienced')).toHaveClass('bg-surface', 'text-dark');
    expect(switchTo('New players')).toHaveAttribute('aria-pressed', 'false');
    expect(switchTo('New players')).toHaveClass('text-text3');
    expect(switchTo('New players')).not.toHaveClass('bg-surface');
    expect(within(card()).getByRole('checkbox', { name: /5 Epidemic cards/ })).toBeInTheDocument();
  });

  it('keeps the choice of New players or Experienced for the game', () => {
    renderRules('/rules/pandemic?p=3');
    fireEvent.click(setupButton());
    fireEvent.click(switchTo('Experienced'));
    cleanup();
    renderRules('/rules/pandemic?p=3');
    fireEvent.click(setupButton());
    expect(switchTo('Experienced')).toHaveAttribute('aria-pressed', 'true');
  });

  it('has no such choice on a game whose rulebook sets up one way', () => {
    renderRules('/rules/love-letter?p=3');
    fireEvent.click(setupButton());
    expect(within(card()).queryByRole('button', { name: 'Experienced' })).toBeNull();
  });

  it("stays closed on Catan when the filter already has a count, and on a game that doesn't ask", () => {
    renderRules('/rules/catan?p=4');
    expect(screen.queryByText('How many are playing?')).toBeNull();
    cleanup();
    renderRules('/rules/love-letter?p=9');
    expect(screen.queryByText('How many are playing?')).toBeNull();
  });

  it('asks how many are playing when the filter has no count the card covers', () => {
    renderRules('/rules/catan?p=2');
    // Two can't play Catan, so the filter's count is no help.
    expect(screen.queryByRole('button', { name: /^Players:/ })).toBeNull();
    // Catan's card asks by itself on opening, with no tap on Setup.
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
    const picker = screen.getByRole('group', { name: 'Players' });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['3', '4', '5', '6']);

    fireEvent.click(within(picker).getByRole('button', { name: '3' }));
    expect(screen.queryByText('How many are playing?')).toBeNull();
    expect(boxes().map((b) => b.textContent)).toContain('Three players: nobody uses the white pieces.');
    expect(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('fills the picked count and leaves the others plain', () => {
    renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const picker = within(screen.getByRole('group', { name: 'Players' }));
    expect(picker.getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
    for (const n of ['3', '5', '6']) {
      expect(picker.getByRole('button', { name: n })).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it('remembers the count it was last used for, where a visit has lost the filter', () => {
    renderRules('/rules/catan?p=5');
    fireEvent.click(setupButton());
    fireEvent.click(boxes()[0]);
    expect(JSON.parse(window.localStorage.getItem('gameroom:setup:catan:players')!)).toBe(5);

    // A reload that kept no filter: the same count, with the tick where it was.
    cleanupAndRender('/rules/catan');
    fireEvent.click(setupButton());
    expect(buttonIn(screen.getByLabelText('Players', { selector: '[role="group"]' }), '5')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'true');
  });

  it('takes a count the filter has and the card covers over the one it was last used for', () => {
    window.localStorage.setItem('gameroom:setup:catan:players', '5');
    renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    expect(buttonIn(screen.getByLabelText('Players', { selector: '[role="group"]' }), '4')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('asks again when what it remembered is no count the card covers', () => {
    window.localStorage.setItem('gameroom:setup:catan:players', '9');
    renderRules('/rules/catan');
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
  });

  it('changes the count on the card, for the card only: the filter keeps its own', () => {
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    expect(
      boxes()
        .map((b) => b.textContent)
        .join(' '),
    ).not.toContain('small frame pieces');

    const picker = screen.getByRole('group', { name: 'Players' });
    expect(within(picker).getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(picker).getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(picker).getByRole('button', { name: '5' }));
    expect(
      boxes()
        .map((b) => b.textContent)
        .join(' '),
    ).toContain('Put the 4 small frame pieces between the larger ones');
    expect(within(picker).getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true');
    expect(router.state.location.search).toBe('?p=4');
  });

  it('draws a number that changes with the count apart from the rest of the line', () => {
    renderRules('/rules/love-letter?p=3');
    fireEvent.click(setupButton());
    const last = boxes().at(-1)!;
    expect(last).toHaveTextContent('Play until someone has 5 favor tokens.');
    expect(within(last).getByText('5').tagName).toBe('B');
  });

  it('ticks a line and unticks it, and keeps the ticks for the next visit to the game', () => {
    renderRules('/rules/pandemic?p=2');
    fireEvent.click(setupButton());
    fireEvent.click(boxes()[0]);
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'true');
    expect(boxes()[1]).toHaveAttribute('aria-checked', 'false');
    expect(JSON.parse(window.localStorage.getItem('gameroom:setup:pandemic')!)).toEqual(['board']);
    fireEvent.click(boxes()[0]);
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(boxes()[1]);

    // Another visit: the tick is where it was left.
    cleanup();
    renderRules('/rules/pandemic?p=3');
    fireEvent.click(setupButton());
    expect(boxes()[1]).toHaveAttribute('aria-checked', 'true');
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'false');
  });

  it('forgets a tick that names no line of the card, and reads nothing else it is given', () => {
    window.localStorage.setItem('gameroom:setup:pandemic', JSON.stringify(['gone', 7, 'board']));
    renderRules('/rules/pandemic?p=2');
    fireEvent.click(setupButton());
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(boxes()[1]);
    expect(JSON.parse(window.localStorage.getItem('gameroom:setup:pandemic')!)).toEqual(['board', 'markers']);
  });

  it('starts empty from storage that is not a list of ticks', () => {
    window.localStorage.setItem('gameroom:setup:pandemic', '{"board":true}');
    renderRules('/rules/pandemic?p=2');
    fireEvent.click(setupButton());
    expect(boxes().filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(0);
  });

  it('folds the steps into a Setup done card when the last line is ticked, and unticking starts again', () => {
    renderRules('/rules/bananagrams?p=4');
    fireEvent.click(setupButton());
    expect(screen.queryByRole('group', { name: 'Setup done' })).toBeNull();
    for (const box of boxes()) fireEvent.click(box);
    const done = screen.getByRole('group', { name: 'Setup done' });
    expect(done).toHaveTextContent(/All \d+ steps ticked/);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    fireEvent.click(within(done).getByRole('button', { name: 'Show steps' }));
    expect(boxes().every((b) => b.getAttribute('aria-checked') === 'true')).toBe(true);
    for (const box of boxes()) fireEvent.click(box);
    expect(boxes().filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(0);
    expect(JSON.parse(window.localStorage.getItem('gameroom:setup:bananagrams')!)).toEqual([]);
  });

  it('takes no focus when the page opens', () => {
    renderRules('/rules/bananagrams?p=4');
    expect(setupButton()).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  /** The page at `path` as a cold load: up first, the games answer after it. */
  function arriveAt(path: string, ...first: Partial<Parameters<typeof CollectionFixture>[0]>[]) {
    const router = createMemoryRouter(
      [
        {
          path: '/rules/:slug',
          element: (
            <FilterProvider>
              <RulesPage />
            </FilterProvider>
          ),
        },
      ],
      { initialEntries: [path] },
    );
    const page = (over: Partial<Parameters<typeof CollectionFixture>[0]>) => tabbedPage(router, over);
    const { rerender } = render(page({ collection: [], cards: new Map(), loaded: false, collectionStatus: 'loading' }));
    expect(screen.queryByRole('button', { name: /Rule Helper/ })).toBeNull();
    for (const answer of first) rerender(page({ collection: [], cards: new Map(), loaded: false, ...answer }));
    rerender(page({}));
  }

  it('takes no focus when the games arrive after the page does', () => {
    arriveAt('/rules/bananagrams?p=4');
    expect(screen.getByRole('button', { name: 'Rule Helper' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('opens a card that needs a count when the games arrive after the page does', () => {
    arriveAt('/rules/catan');
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'true');
    // Picking the count leaves it open.
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' }));
    expect(screen.getByRole('button', { name: 'Close Rule Helper' })).toBeInTheDocument();
  });

  it('opens that card when a try after a failed one brings the games', () => {
    arriveAt('/rules/catan', { collectionStatus: 'failed' });
    expect(screen.getByRole('button', { name: 'Rule Helper' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('hands focus to the Setup tab when picking the count takes the picker away', () => {
    // Catan's card asks for a count, so the helper opens on the picker.
    renderRules('/rules/catan');
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' }));
    expect(screen.getByRole('button', { name: 'Setup' })).toHaveFocus();
  });

  it('leaves focus alone when something else has it as the count is picked', () => {
    renderRules('/rules/bananagrams?p=4');
    fireEvent.click(setupButton());
    const elsewhere = document.body.appendChild(document.createElement('button'));
    elsewhere.focus();
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '5' }));
    expect(setupButton()).not.toHaveFocus();
    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
  });

  it('keeps every tick on a visit, and a change of count keeps only what still applies', () => {
    window.localStorage.setItem(
      'gameroom:setup:love-letter',
      JSON.stringify(['reference', 'deck', 'aside', 'deal', 'first-player', 'tokens-to-win@3']),
    );
    renderRules('/rules/love-letter?p=3');
    fireEvent.click(setupButton());
    fireEvent.click(screen.getByRole('button', { name: 'Show steps' }));
    expect(boxes().every((b) => b.getAttribute('aria-checked') === 'true')).toBe(true);
    // Two players adds a line and token count, so only unchanged lines stay ticked.
    cleanupAndRender('/rules/love-letter?p=2');
    fireEvent.click(setupButton());
    expect(boxes().filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(5);
    expect(boxes().find((b) => /3 more cards/.test(b.textContent ?? ''))).toHaveAttribute('aria-checked', 'false');
  });

  it('opens by itself on the extension’s own page, asking for the count', () => {
    renderRules('/rules/catan/5-6-player-extension');
    expect(screen.getByRole('button', { name: 'Close Rule Helper' })).toBeInTheDocument();
  });

  it('keeps each part’s saved setup its own when the page turns from one to the other', async () => {
    const PART = 'gameroom:setup:catan.5-6-player-extension';
    const stored = (key: string) => JSON.parse(window.localStorage.getItem(key)!) as unknown;
    window.localStorage.setItem(PART, JSON.stringify(['mine']));
    window.localStorage.setItem(`${PART}:players`, '6');
    window.localStorage.setItem('gameroom:setup:catan:players', '4');
    const router = renderRules('/rules/catan');
    fireEvent.click(setupButton());
    fireEvent.click(boxes()[0]);
    const main = stored('gameroom:setup:catan');

    await act(() => router.navigate('/rules/catan/5-6-player-extension'));
    expect(stored(PART)).toEqual(['mine']);
    expect(stored(`${PART}:players`)).toBe(6);
    expect(stored(`${PART}:experienced`)).toBe(false);
    // A tick on the part saves under the part's key alone.
    fireEvent.click(boxes()[0]);
    expect(stored(PART)).toHaveLength(1);
    expect(stored('gameroom:setup:catan')).toEqual(main);

    await act(() => router.navigate('/rules/catan'));
    expect(stored('gameroom:setup:catan')).toEqual(main);
    expect(stored('gameroom:setup:catan:players')).toBe(4);
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'true');
  });

  it('keeps a part’s saved setup when its card arrives after the page', () => {
    const PART = 'gameroom:setup:catan.5-6-player-extension';
    window.localStorage.setItem(PART, JSON.stringify(['mine']));
    window.localStorage.setItem(`${PART}:experienced`, 'true');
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
      { initialEntries: ['/rules/catan/5-6-player-extension'] },
    );
    const page = (over: Partial<Parameters<typeof CollectionFixture>[0]>) => tabbedPage(router, over);
    // Until the cards arrive, the page reads and writes the game's own keys.
    const { rerender } = render(page({ cards: new Map() }));
    rerender(page({}));
    expect(JSON.parse(window.localStorage.getItem(PART)!)).toEqual(['mine']);
    expect(window.localStorage.getItem(`${PART}:experienced`)).toBe('true');
  });

  it('asks for the part’s own count after a count the part doesn’t cover was tapped on the game’s card', async () => {
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    fireEvent.click(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '3' }));
    await act(() => router.navigate('/rules/catan/5-6-player-extension'));
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
  });

  it('opens a line’s rulebook at its page with the rulebook’s words to mark, as a citation does', () => {
    const router = renderRules('/rules/catan?p=5');
    fireEvent.click(setupButton());
    const chip = within(card()).getAllByRole('link', { name: '5–6 Player Extension, 5–6 p.2' })[0];
    expect(chip).toHaveTextContent('5–6 Player Extension, 5–6 p.2');
    expect(chip).toHaveAttribute('href', expect.stringMatching(/5-6-player-extension\.pdf#page=2$/));
    fireEvent.click(chip);
    expect(router.state.location.pathname).toBe('/rules/catan/5-6-player-extension');
    expect(router.state.location.search).toBe('?page=2');
    expect(router.state.location).toMatchObject({
      state: {
        quote: 'Take the four small frame pieces from CATAN 5–6 and insert them between the larger CATAN frame pieces',
      },
    });
    expect(router.state.historyAction).toBe('REPLACE');
    // The window stays put until the reader moves it, as for a citation.
    expect(router.state.preventScrollReset).toBe(true);
  });

  it('names a line of the game’s own rulebook by its page alone', () => {
    renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const chip = within(card()).getAllByRole('link', { name: 'Base game, p.4' })[0];
    expect(chip).toHaveTextContent(/^Base game, p\.4$/);
  });

  it('leaves a click meant for a new tab to the browser', () => {
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    fireEvent.click(within(card()).getAllByRole('link', { name: 'Base game, p.4' })[0], { ctrlKey: true });
    expect(router.state.location.pathname).toBe('/rules/catan');
  });

  it('leaves any button but the main one, and any modifier, to the browser, and takes the main one itself', () => {
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const chip = within(card()).getAllByRole('link', { name: 'Base game, p.4' })[0];
    for (const init of [{ button: 1 }, { button: 2 }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
      expect(fireEvent.click(chip, init)).toBe(true);
      expect(router.state.location.search).toBe('?p=4');
    }
    // A plain click is the page's: the browser's own navigation is stopped.
    expect(fireEvent.click(chip)).toBe(false);
    expect(router.state.location.search).toBe('?page=4');
  });

  it('opens the PDF itself, in a new tab, when the reader failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reader.fails = true;
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const chip = (await within(card()).findAllByRole('link', { name: /^Base game, page 4: PDF/ }))[0];
    await vi.waitFor(() => expect(chip).toHaveTextContent('PDF ↗'));
    expect(chip).toHaveAttribute('target', '_blank');
    expect(chip).toHaveAttribute('href', expect.stringMatching(/catan\.pdf#page=4$/));
    fireEvent.click(chip);
    expect(router.state.location.search).toBe('?p=4');
  });

  it('puts a game’s rulebook tabs above its title and the buttons', () => {
    renderRules('/rules/catan?p=4');
    const tabs = screen.getByRole('navigation', { name: 'Rulebooks' });
    expect(
      tabs.compareDocumentPosition(screen.getByRole('heading', { name: 'Catan' })) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(tabs.compareDocumentPosition(setupButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('puts Pick a player inside the step where the group chooses someone, and opens it without ticking the step', async () => {
    renderRules('/rules/bananagrams?p=4');
    fireEvent.click(setupButton());
    const setup = within(screen.getByRole('region', { name: /^Setup for / }));
    const pick = setup.getByRole('button', { name: 'Pick a player' });
    const step = boxes().find((b) => /Pick a player to call/.test(b.getAttribute('aria-label') ?? ''))!;
    expect(step).toHaveAttribute('aria-checked', 'false');
    // A step that has the button inside it needs none of its own under the steps.
    expect(screen.getAllByRole('button', { name: 'Pick a player' })).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Pick a player' })).toBeNull();
    fireEvent.click(pick);
    expect(pick).toHaveAttribute('aria-expanded', 'true');
    expect(step).toHaveAttribute('aria-checked', 'false');
    const picker = await screen.findByRole('region', { name: 'Pick a player' });
    expect(within(picker).getByRole('link', { name: 'Open the full Pick a player page' })).toHaveAttribute(
      'href',
      '/first/bananagrams',
    );
    expect(await within(picker).findByRole('button', { name: 'Spin' })).toBeInTheDocument();
    fireEvent.click(pick);
    expect(screen.queryByRole('region', { name: 'Pick a player' })).toBeNull();
  });
});

/** Another visit: the page gone, then rendered again. */
function cleanupAndRender(path: string) {
  cleanup();
  return renderRules(path);
}

/** Dominion alone, as no other game is on its page. */
const DOMINION = SHELF.filter((g) => g.slug === 'dominion');

describe('the Kingdom cards step on the Dominion setup card', () => {
  const experienced = () => press(card(), 'Experienced');
  const choose = () => buttonIn(card(), /^Choose Kingdom cards/);

  const finish = () => {
    const sheet = screen.getByLabelText(/Kingdom cards$/, { selector: '[role="dialog"]' });
    fireEvent.click(within(sheet).getByText('Done', { selector: 'button' }));
  };
  const ticked = () => within(card()).queryAllByRole('checkbox', { checked: true });

  it('opens the Kingdom picker in a pop-up, and keeps the picks with the game', () => {
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    expect(choose()).toHaveTextContent(/^Choose Kingdom cards$/);
    // A tap on the button doesn't tick the step it sits in.
    expect(ticked()).toHaveLength(0);
    fireEvent.click(choose());
    fireEvent.click(kingdomCard('Village'));
    expect(window.localStorage.getItem('gameroom:score:dominion:deal')).toBe('["Village"]');
    finish();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the pop-up on the cards the game already has', () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', '["Village"]');
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    expect(onlyChosen(screen.getByRole('dialog', { name: 'Kingdom cards' }))).toHaveTextContent('1 of 10');
  });

  /** Dominion's pop-up over nine saved cards. */
  const nineChosen = () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify(FIRST_GAME.slice(0, 9)));
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
  };

  it('leaves the Kingdom step unticked on Done before ten cards are chosen', () => {
    nineChosen();
    finish();
    expect(ticked()).toHaveLength(0);
  });

  it('ticks the Kingdom step on a later Done, once ten cards are chosen', () => {
    nineChosen();
    finish();
    fireEvent.click(choose());
    fireEvent.click(kingdomCard('Workshop'));
    finish();
    expect(ticked()).toHaveLength(1);
  });

  it('counts only the base game cards towards the tick on the Dominion card', () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify([...FIRST_GAME.slice(0, 9), 'Mill']));
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    finish();
    expect(ticked()).toHaveLength(0);
  });

  it("ticks Intrigue's own step from ten cards of both sets", () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify([...FIRST_GAME.slice(0, 9), 'Mill']));
    renderRules('/rules/dominion/intrigue?p=3', DOMINION);
    fireEvent.click(setupButton());
    fireEvent.click(choose());
    finish();
    expect(ticked()).toHaveLength(1);
  });

  it('leaves a step the table ticked itself ticked when Done follows ten cards', () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify(FIRST_GAME));
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    finish();
    expect(ticked()).toHaveLength(1);
    fireEvent.click(choose());
    finish();
    expect(ticked()).toHaveLength(1);
  });

  it('is on no other game, nor on the Intrigue tab', () => {
    renderRules('/rules/exploding-kittens?p=4');
    fireEvent.click(setupButton());
    expect(within(card()).queryByRole('button', { name: /^Choose Kingdom cards/ })).toBeNull();
  });

  it("takes Intrigue's cards too on Intrigue's own setup card, with the sets to choose between", () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', '["Cellar","Mill"]');
    renderRules('/rules/dominion/intrigue?p=3', DOMINION);
    fireEvent.click(setupButton());
    // The Intrigue step, not the base game's, takes the button, and counts Intrigue's cards too.
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(onlyChosen(sheet)).toHaveTextContent('2 of 10');
    expect(within(sheet).getByRole('group', { name: 'Sets' })).toBeInTheDocument();
    expect(kingdomCards()).toHaveLength(52);
  });

  it("counts only the base game's picks on the Dominion card", () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', '["Cellar","Mill"]');
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(onlyChosen(sheet)).toHaveTextContent('1 of 10');
  });

  it("shows the base game's cards alone on the Dominion card", () => {
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(within(sheet).queryByRole('group', { name: 'Sets' })).toBeNull();
    expect(kingdomCards()).toHaveLength(26);
  });

  const FIRST = 'gameroom:score:dominion:first-game';
  const OWN = 'gameroom:score:dominion:deal';
  const saved = (key: string) => JSON.parse(window.localStorage.getItem(key)!) as string[];

  it("offers new players the rulebook's first-game cards, and fills them in, with no Kingdom to choose", () => {
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    expect(within(card()).queryByRole('button', { name: /Kingdom cards$/ })).toBeNull();
    expect(within(card()).getByRole('checkbox', { name: /^For a first game use Cellar/ })).toBeInTheDocument();
    fireEvent.click(within(card()).getByRole('button', { name: 'Use these cards' }));
    expect(saved(FIRST)).toEqual(FIRST_GAME);
    // The pop-up opens on them, so the table sees what was filled in.
    const sheet = screen.getByRole('dialog', { name: 'Recommended Kingdom cards' });
    expect(onlyChosen(sheet)).toHaveTextContent('10 of 10');
    finish();
    experienced();
    expect(within(card()).queryByRole('checkbox', { name: /^For a first game/ })).toBeNull();
    expect(choose()).toHaveTextContent(/^Choose Kingdom cards$/);
  });

  it('ticks the first-game step, not the Kingdom step, when the pop-up opens from Use these cards', () => {
    renderRules('/rules/dominion?p=3', DOMINION);
    fireEvent.click(setupButton());
    fireEvent.click(within(card()).getByRole('button', { name: 'Use these cards' }));
    finish();
    expect(within(card()).getByRole('checkbox', { name: /^For a first game/ })).toBeChecked();
    experienced();
    expect(ticked()).toHaveLength(0);
  });

  describe("when the Kingdom step is New players' too, as the live card has it", () => {
    const LIVE = readCards(
      [...SETUP_CARDS].map((c) =>
        c.gameId === 'dominion'
          ? {
              ...c,
              body: c.body.replace(/("id":"kingdom","text":\[[^\]]*\],"counts":null,"level":)"experienced"/, '$1null'),
            }
          : c,
      ),
    );
    const open = (path = '/rules/dominion?p=3') => {
      renderRules(path, DOMINION, { cards: LIVE });
      fireEvent.click(setupButton());
    };
    const recommended = () => buttonIn(card(), /^Recommended Kingdom cards/);
    const sheet = () => screen.getByRole('dialog', { name: /Kingdom cards$/ });
    const count = () => onlyChosen(sheet());

    it('calls the step Recommended for new players and opens on the first ten, ready to Done', () => {
      open();
      fireEvent.click(recommended());
      expect(sheet()).toHaveAccessibleName('Recommended Kingdom cards');
      expect(count()).toHaveTextContent('10 of 10');
      for (const name of FIRST_GAME) expect(kingdomCard(name)).toHaveAttribute('aria-pressed', 'true');
      finish();
      expect(ticked()).toHaveLength(1);
    });

    it('keeps a swap for new players, and leaves the other list alone', () => {
      window.localStorage.setItem(OWN, '["Village"]');
      open();
      fireEvent.click(recommended());
      fireEvent.click(kingdomCard('Moat'));
      fireEvent.click(kingdomCard('Gardens'));
      finish();
      experienced();
      fireEvent.click(choose());
      expect(sheet()).toHaveAccessibleName('Kingdom cards');
      expect(count()).toHaveTextContent('1 of 10');
      finish();
      press(card(), 'New players');
      fireEvent.click(recommended());
      expect(kingdomCard('Gardens')).toHaveAttribute('aria-pressed', 'true');
      expect(kingdomCard('Moat')).toHaveAttribute('aria-pressed', 'false');
      expect(saved(OWN)).toEqual(['Village']);
    });

    it('starts over with the first ten when the list was emptied', () => {
      open();
      fireEvent.click(recommended());
      fireEvent.click(choice('Clear choices'));
      expect(count()).toHaveTextContent('0 of 10');
      finish();
      fireEvent.click(recommended());
      expect(count()).toHaveTextContent('10 of 10');
    });

    it('tells the score pad which list the table is playing', () => {
      const table = () => window.localStorage.getItem('gameroom:score:dominion:table');
      open();
      expect(table()).toBe('"own"');
      fireEvent.click(recommended());
      expect(table()).toBe('"first"');
      finish();
      experienced();
      expect(table()).toBe('"own"');
      press(card(), 'New players');
      expect(table()).toBe('"first"');
    });

    it("leaves Intrigue's step and list as they were", () => {
      open('/rules/dominion/intrigue?p=3');
      fireEvent.click(choose());
      expect(sheet()).toHaveAccessibleName('Kingdom cards');
      expect(count()).toHaveTextContent('0 of 10');
    });
  });

  it('has no first-game button on Intrigue or another game', () => {
    renderRules('/rules/dominion/intrigue?p=3', DOMINION);
    fireEvent.click(setupButton());
    expect(within(card()).queryByRole('button', { name: 'Use these cards' })).toBeNull();
  });
});

describe('a setup step that names a piece', () => {
  it('keeps its box and the piece as two buttons, and a tap on its words still ticks it', async () => {
    const image = 'data:image/webp;base64,UklGRAAAAABXRUJQ';
    stubGraphql({
      RulePictures: ({ names }) => ({
        rulePictures: (names as string[]).map((name) => ({ name, image, dark: null })),
      }),
    });
    renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    // The same box before the picture is in, so a keyboard on it stays there.
    const early = within(card()).getByRole('checkbox', { name: /robber/ });
    early.focus();
    const piece = await within(card()).findByText('robber', { selector: '[role="button"]' });
    expect(early).toHaveFocus();
    const step = piece.closest('li')!;
    const box = within(step).getByRole('checkbox');
    expect(box).not.toContainElement(piece);
    expect(box).toHaveAccessibleName(expect.stringMatching(/robber/) as string);
    expect(box).not.toHaveAccessibleName(expect.stringMatching(/[{}]/) as string);
    // A step that names none is one button, words and all.
    const plain = within(card()).getByText(/^Assemble the sea frame/);
    expect(plain.closest('[role="checkbox"]')).not.toBeNull();
    fireEvent.click(piece);
    expect(screen.getByRole('dialog', { name: 'robber' })).toBeInTheDocument();
    expect(box).not.toBeChecked();
    fireEvent.click(piece.closest('[role="presentation"]')!);
    expect(box).toBeChecked();
    expect(within(step).getByRole('button', { name: /^robber/ })).toHaveClass('underline');
  });
});
