import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import RulesPage from '../components/RulesPage';
import { FilterProvider } from '../context/FilterContext';
import { SHELF } from './helpers/collection';
import { FIRST_GAME } from '../utils/kingdomCards';
import { TABBED } from './helpers/tabbed';
import type { Game } from '../data/types';
import { CollectionFixture } from './helpers/GamesFixture';

// pdf.js needs a real browser (PdfReader.test.tsx covers the reader): a
// stand-in that says what it was asked to show, and fails when told to.
const reader = vi.hoisted(() => ({ fails: false }));
vi.mock('../components/PdfReader', async () => {
  const { useEffect } = await import('react');
  return {
    default: function PdfReader({
      src,
      jump,
      onFail,
    }: {
      src: string;
      jump?: { page: number; quote?: string };
      onFail?: (src: string) => void;
    }) {
      useEffect(() => {
        if (reader.fails) onFail?.(src);
      }, [onFail, src]);
      return <section aria-label="reader" data-src={src} data-page={jump?.page} data-quote={jump?.quote} />;
    },
  };
});

afterEach(() => {
  reader.fails = false;
  window.localStorage.clear();
});

/** The rules page at `path` in a memory router, as the app routes it with the filter's store around. */
function renderRules(path: string, collection: Game[] = TABBED) {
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
    <CollectionFixture collection={collection}>
      <RouterProvider router={router} />
    </CollectionFixture>,
  );
  return router;
}

const setupButton = () => screen.getByRole('button', { name: /^(Close setup|Setup)$/ });
const card = () => screen.getByRole('region', { name: /^Setup for / });
const boxes = () => within(card()).getAllByRole('checkbox');

describe('the setup card on the rules page', () => {
  it('is on a game that has one and not on one that has none', () => {
    renderRules('/rules/splendor');
    expect(screen.queryByRole('button', { name: 'Setup' })).toBeNull();
  });

  it('shows the Setup button, and the card with the filter’s count only once it is opened', () => {
    renderRules('/rules/exploding-kittens?p=4');
    expect(screen.queryByRole('region', { name: /^Setup for / })).toBeNull();
    expect(setupButton()).toHaveAttribute('aria-expanded', 'false');
    expect(setupButton()).toHaveTextContent(/^Setup$/);

    fireEvent.click(setupButton());
    expect(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '4' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(setupButton()).toHaveAttribute('aria-expanded', 'true');
    expect(setupButton()).toHaveTextContent(/^Close setup$/);
    expect(boxes().map((b) => b.textContent || b.getAttribute('aria-label'))).toEqual([
      'Take out the 4 Exploding Kittens and set them aside.',
      'Take out the 6 Defuse cards and deal 1 to each player.',
      'Shuffle the deck and deal 7 cards each, so everyone holds 8.',
      'Put 2 of the extra Defuse cards back in the deck.',
      'Put 3 Exploding Kittens back in the deck; the rest leave the game.',
      'Shuffle the deck facedown as the Draw Pile, with room for a discard pile.',
      'Pick a player to go first.',
    ]);
    fireEvent.click(setupButton());
    expect(screen.queryByRole('region', { name: /^Setup for / })).toBeNull();
  });

  it('offers New players or Experienced where the rulebook sets up two ways, and keeps the choice for the game', () => {
    renderRules('/rules/pandemic?p=3');
    fireEvent.click(setupButton());
    const switchTo = (name: string) => within(card()).getByRole('button', { name });
    expect(switchTo('New players')).toHaveAttribute('aria-pressed', 'true');
    expect(switchTo('New players')).toHaveClass('bg-surface', 'text-dark');
    expect(switchTo('Experienced')).toHaveAttribute('aria-pressed', 'false');
    expect(switchTo('Experienced')).toHaveClass('text-text3');
    expect(switchTo('Experienced')).not.toHaveClass('bg-surface');
    expect(boxes().some((b) => /4 Epidemic cards/.test(b.textContent ?? ''))).toBe(true);
    fireEvent.click(switchTo('Experienced'));
    expect(switchTo('Experienced')).toHaveAttribute('aria-pressed', 'true');
    expect(switchTo('Experienced')).toHaveClass('bg-surface', 'text-dark');
    expect(switchTo('New players')).toHaveAttribute('aria-pressed', 'false');
    expect(switchTo('New players')).toHaveClass('text-text3');
    expect(switchTo('New players')).not.toHaveClass('bg-surface');
    expect(boxes().some((b) => /5 Epidemic cards/.test(b.textContent ?? ''))).toBe(true);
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
    expect(boxes().map((b) => b.textContent)).toContain(
      "Three players on the beginners' map: nobody uses the red start position.",
    );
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
    expect(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '5' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(boxes()[0]).toHaveAttribute('aria-checked', 'true');

    // The filter, when it has a count the card covers, wins over what was left.
    cleanupAndRender('/rules/catan?p=4');
    fireEvent.click(setupButton());
    expect(within(screen.getByRole('group', { name: 'Players' })).getByRole('button', { name: '4' })).toHaveAttribute(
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
    ).not.toContain('sea frames');

    const picker = screen.getByRole('group', { name: 'Players' });
    expect(within(picker).getByRole('button', { name: '4' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(picker).getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(picker).getByRole('button', { name: '5' }));
    expect(
      boxes()
        .map((b) => b.textContent)
        .join(' '),
    ).toContain('Add the 4 small sea frames to the frame.');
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

  it('closes the card on the last tick and turns the button into a green Set up, which a tap resets', () => {
    renderRules('/rules/bananagrams?p=4');
    fireEvent.click(setupButton());
    for (const box of boxes()) fireEvent.click(box);
    expect(screen.queryByRole('region', { name: /^Setup for / })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Setup' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Players:/ })).toBeNull();
    const done = screen.getByRole('button', { name: /^Set up, done/ });
    expect(done).toHaveTextContent('Set up');

    fireEvent.click(done);
    expect(screen.getByRole('button', { name: 'Close setup' })).toBeInTheDocument();
    expect(boxes().filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(0);
    expect(JSON.parse(window.localStorage.getItem('gameroom:setup:bananagrams')!)).toEqual([]);
  });

  it('hands focus to the Done button when the last tick unmounts what had it', () => {
    renderRules('/rules/bananagrams?p=4');
    fireEvent.click(setupButton());
    const all = boxes();
    all.slice(0, -1).forEach((b) => fireEvent.click(b));
    const last = boxes().at(-1)!;
    last.focus();
    fireEvent.click(last);
    expect(screen.getByRole('button', { name: /^Set up, done/ })).toHaveFocus();
  });

  it('takes no focus when the page opens', () => {
    renderRules('/rules/bananagrams?p=4');
    expect(setupButton()).not.toHaveFocus();
    expect(document.body).toHaveFocus();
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

  it('is done again on a visit when every line was ticked, without opening', () => {
    window.localStorage.setItem('gameroom:setup:bananagrams', JSON.stringify(['bunch', 'tiles@4', 'split']));
    renderRules('/rules/bananagrams?p=4');
    expect(screen.getByRole('button', { name: /^Set up, done/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^Setup for / })).toBeNull();
  });

  it('is not done for a count whose lines are not all ticked: a change of count keeps only what still applies', () => {
    window.localStorage.setItem(
      'gameroom:setup:love-letter',
      JSON.stringify(['reference', 'deck', 'aside', 'deal', 'first-player', 'tokens-to-win@3']),
    );
    renderRules('/rules/love-letter?p=3');
    expect(screen.getByRole('button', { name: /^Set up, done/ })).toBeInTheDocument();
    // Two players has one more line and its own token count, so it isn't done: only the lines that don't change stay ticked.
    cleanupAndRender('/rules/love-letter?p=2');
    fireEvent.click(setupButton());
    expect(boxes().filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(5);
    expect(boxes().find((b) => /3 more cards/.test(b.textContent ?? ''))).toHaveAttribute('aria-checked', 'false');
  });

  it('opens a line’s rulebook at its page with the rulebook’s words to mark, as a citation does', () => {
    const router = renderRules('/rules/catan?p=5');
    fireEvent.click(setupButton());
    const chip = within(card()).getByRole('link', { name: '5–6 Player Extension, 5–6 p.3' });
    expect(chip).toHaveTextContent('5–6 Player Extension, 5–6 p.3');
    expect(chip).toHaveAttribute('href', expect.stringMatching(/5-6-player-extension\.pdf#page=3$/));
    fireEvent.click(chip);
    expect(router.state.location.pathname).toBe('/rules/catan/5-6-player-extension');
    expect(router.state.location.search).toBe('?page=3');
    expect(router.state.location).toMatchObject({
      state: {
        quote: 'Assemble the frame as specified in CATAN and add the 4 small sea frame pieces from CATAN 5-6',
      },
    });
    expect(router.state.historyAction).toBe('REPLACE');
    // The window stays put until the reader moves it, as for a citation.
    expect(router.state.preventScrollReset).toBe(true);
  });

  it('names a line of the game’s own rulebook by its page alone', () => {
    renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const chip = within(card()).getAllByRole('link', { name: 'Base game, p.3' })[0];
    expect(chip).toHaveTextContent(/^Base game, p\.3$/);
  });

  it('leaves a click meant for a new tab to the browser', () => {
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    fireEvent.click(within(card()).getAllByRole('link', { name: 'Base game, p.3' })[0], { ctrlKey: true });
    expect(router.state.location.pathname).toBe('/rules/catan');
  });

  it('leaves any button but the main one, and any modifier, to the browser, and takes the main one itself', () => {
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const chip = within(card()).getAllByRole('link', { name: 'Base game, p.3' })[0];
    for (const init of [{ button: 1 }, { button: 2 }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
      expect(fireEvent.click(chip, init)).toBe(true);
      expect(router.state.location.search).toBe('?p=4');
    }
    // A plain click is the page's: the browser's own navigation is stopped.
    expect(fireEvent.click(chip)).toBe(false);
    expect(router.state.location.search).toBe('?page=3');
  });

  it('opens the PDF itself, in a new tab, when the reader failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reader.fails = true;
    const router = renderRules('/rules/catan?p=4');
    fireEvent.click(setupButton());
    const chip = (await within(card()).findAllByRole('link', { name: /^Base game, page 3: PDF/ }))[0];
    await vi.waitFor(() => expect(chip).toHaveTextContent('PDF ↗'));
    expect(chip).toHaveAttribute('target', '_blank');
    expect(chip).toHaveAttribute('href', expect.stringMatching(/catan\.pdf#page=3$/));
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

  it('puts Pick a player inside the step where the group chooses someone, as its own link that does not tick the step', () => {
    renderRules('/rules/bananagrams?p=4');
    fireEvent.click(setupButton());
    const link = within(screen.getByRole('region', { name: /^Setup for / })).getByRole('link', {
      name: 'Pick a player',
    });
    expect(link).toHaveAttribute('href', '/first/bananagrams');
    const step = boxes().find((b) => /Pick a player to call/.test(b.getAttribute('aria-label') ?? ''))!;
    expect(step).toHaveAttribute('aria-checked', 'false');
    // A step that has the link inside it needs no button of its own under the steps.
    expect(screen.getAllByRole('link', { name: 'Pick a player' })).toHaveLength(1);
    fireEvent.click(link);
    expect(step).toHaveAttribute('aria-checked', 'false');
  });
});

/** Another visit: the page gone, then rendered again. */
function cleanupAndRender(path: string) {
  cleanup();
  return renderRules(path);
}

describe('the Kingdom cards step on the Dominion setup card', () => {
  const experienced = () => fireEvent.click(within(card()).getByRole('button', { name: 'Experienced' }));
  const choose = () => within(card()).getByRole('button', { name: /^Choose Kingdom cards/ });

  it('opens the Kingdom picker in a pop-up, and keeps the picks with the game', () => {
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    experienced();
    expect(choose()).toHaveTextContent(/^Choose Kingdom cards$/);
    // A tap on the button doesn't tick the step it sits in.
    expect(within(card()).queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Village/ }));
    expect(window.localStorage.getItem('gameroom:score:dominion:deal')).toBe('["Village"]');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(choose());
    expect(within(sheet).getByRole('button', { name: /Show only chosen cards/ })).toHaveTextContent('1 of 10');
  });

  it('ticks the Kingdom step on Done once ten cards are chosen, and not before', () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify(FIRST_GAME.slice(0, 9)));
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Kingdom cards' })).getByRole('button', { name: 'Done' }),
    );
    expect(within(card()).queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
    fireEvent.click(choose());
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Kingdom cards' })).getByRole('button', { name: /^Workshop/ }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Kingdom cards' })).getByRole('button', { name: 'Done' }),
    );
    expect(within(card()).queryAllByRole('checkbox', { checked: true })).toHaveLength(1);
  });

  const finish = () => {
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
  };
  const ticked = () => within(card()).queryAllByRole('checkbox', { checked: true });

  it('counts only the base game cards towards the tick on the Dominion card', () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify([...FIRST_GAME.slice(0, 9), 'Mill']));
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    finish();
    expect(ticked()).toHaveLength(0);
  });

  it("ticks Intrigue's own step from ten cards of both sets", () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify([...FIRST_GAME.slice(0, 9), 'Mill']));
    renderRules('/rules/dominion/intrigue?p=3', SHELF);
    fireEvent.click(setupButton());
    fireEvent.click(choose());
    finish();
    expect(ticked()).toHaveLength(1);
  });

  it('leaves a step the table ticked itself ticked when Done follows ten cards', () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', JSON.stringify(FIRST_GAME));
    renderRules('/rules/dominion?p=3', SHELF);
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
    renderRules('/rules/dominion/intrigue?p=3', SHELF);
    fireEvent.click(setupButton());
    // The Intrigue step, not the base game's, takes the button, and counts Intrigue's cards too.
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(within(sheet).getByRole('button', { name: /Show only chosen cards/ })).toHaveTextContent('2 of 10');
    expect(within(sheet).getByRole('group', { name: 'Sets' })).toBeInTheDocument();
    expect(within(sheet).getByRole('group', { name: 'Cards' }).querySelectorAll('button')).toHaveLength(52);
  });

  it("counts only the base game's picks on the Dominion card", () => {
    window.localStorage.setItem('gameroom:score:dominion:deal', '["Cellar","Mill"]');
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(within(sheet).getByRole('button', { name: /Show only chosen cards/ })).toHaveTextContent('1 of 10');
  });

  it("shows the base game's cards alone on the Dominion card", () => {
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    experienced();
    fireEvent.click(choose());
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(within(sheet).queryByRole('group', { name: 'Sets' })).toBeNull();
    expect(within(sheet).getByRole('group', { name: 'Cards' }).querySelectorAll('button')).toHaveLength(26);
  });

  it("offers new players the rulebook's first-game cards, and fills them in, with no Kingdom to choose", () => {
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    expect(within(card()).queryByRole('button', { name: /^Choose Kingdom cards/ })).toBeNull();
    expect(within(card()).getByRole('checkbox', { name: /^For a first game use Cellar/ })).toBeInTheDocument();
    fireEvent.click(within(card()).getByRole('button', { name: 'Use these cards' }));
    expect(window.localStorage.getItem('gameroom:score:dominion:deal')).toBe(JSON.stringify(FIRST_GAME));
    // The pop-up opens on them, so the table sees what was filled in.
    const sheet = screen.getByRole('dialog', { name: 'Kingdom cards' });
    expect(within(sheet).getByRole('button', { name: /Show only chosen cards/ })).toHaveTextContent('10 of 10');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    experienced();
    expect(within(card()).queryByRole('checkbox', { name: /^For a first game/ })).toBeNull();
    expect(choose()).toHaveTextContent(/^Choose Kingdom cards$/);
  });

  it('ticks the first-game step, not the Kingdom step, when the pop-up opens from Use these cards', () => {
    renderRules('/rules/dominion?p=3', SHELF);
    fireEvent.click(setupButton());
    fireEvent.click(within(card()).getByRole('button', { name: 'Use these cards' }));
    finish();
    expect(within(card()).getByRole('checkbox', { name: /^For a first game/ })).toBeChecked();
    experienced();
    expect(ticked()).toHaveLength(0);
  });

  it('has no first-game button on Intrigue or another game', () => {
    renderRules('/rules/dominion/intrigue?p=3', SHELF);
    fireEvent.click(setupButton());
    expect(within(card()).queryByRole('button', { name: 'Use these cards' })).toBeNull();
  });
});
