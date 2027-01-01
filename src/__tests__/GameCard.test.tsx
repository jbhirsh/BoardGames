import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameCard from '../components/GameCard';
import { SHELF } from './helpers/collection';
import { FilterProvider } from '../context/FilterContext';
import { quickGame, mediumGame, sevenWondersGame, deckGame, addonGame, speedSub } from './testData';
import type { Game } from '../data/types';
import { renderRouted } from './routed';
import { stubMatchMedia } from './helpers/stubMatchMedia';

function renderWithContext(ui: React.ReactElement, url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>{ui}</FilterProvider>
    </MemoryRouter>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('GameCard', () => {
  it('is open at once where Back asks its history entry to open it again', () => {
    window.history.replaceState({ reopen: { anchor: 'game-quick-game', name: 'Quick Game' } }, '');
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.getByRole('dialog', { name: 'About Quick Game' })).toBeInTheDocument();
    window.history.replaceState(null, '');
  });

  it('renders the game name', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.getByText('Quick Game')).toBeInTheDocument();
  });

  it('shows how hard it is to learn beside the players and time', () => {
    renderWithContext(<GameCard game={{ ...quickGame, weight: 2.31 }} />);
    expect(screen.getByText('Difficulty: Medium')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
  });

  it("shows a deck's difficulty as the span of its games", () => {
    const deck = {
      ...deckGame,
      subgames: [
        { ...deckGame.subgames![0], weight: 1.1 },
        { ...deckGame.subgames![1], weight: 1.2 },
      ],
    };
    renderWithContext(<GameCard game={deck} />);
    expect(screen.getByText(/^Difficulty: Light/)).toBeInTheDocument();
  });

  it('shows no difficulty when none is known', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.queryByText(/Difficulty/)).not.toBeInTheDocument();
  });

  it('renders the player count and duration', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.getByText('2–4')).toBeInTheDocument();
    expect(screen.getByText('10 min')).toBeInTheDocument();
  });

  it('renders an award badge that counts the wins when opened', () => {
    const game: Game = { ...quickGame, awards: [{ name: 'Spiel des Jahres', year: 2016, result: 'Winner' }] };
    renderWithContext(<GameCard game={game} />);
    fireEvent.click(screen.getByRole('button', { name: `${game.name}: 1 award, show which` }));
    expect(screen.getByRole('group', { name: `${game.name}: 1 award` })).toHaveTextContent('1 win');
  });

  it('shows no award pill at all when the game has no wins', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.queryByText(/award/)).not.toBeInTheDocument();
    expect(document.querySelector('.awards')).toBeNull();
  });

  it('renders keyword pills', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.getByText('Cards')).toBeInTheDocument();
    expect(screen.getByText('Family')).toBeInTheDocument();
  });

  it('renders the short description', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(document.querySelector('.card-desc')).toHaveTextContent('A quick card game.');
  });

  it('renders Play link pointing to /rules/slug when game has rules', () => {
    renderWithContext(<GameCard game={quickGame} />);
    const rulesLink = screen.getByTitle('Play Quick Game');
    expect(rulesLink).toBeInTheDocument();
    expect(rulesLink.closest('a')).toHaveAttribute('href', '/rules/quick-game');
  });

  it('names Play for its game on a small arrow, with no other action on the card', () => {
    renderWithContext(<GameCard game={quickGame} />);
    expect(screen.getByRole('link', { name: 'Play Quick Game' })).toHaveTextContent('');
    expect(screen.queryByRole('link', { name: 'Rules' })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Watch Tutorial')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Word Checker')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Score Calculator')).not.toBeInTheDocument();
  });

  it('points Rules at the add-on the players filter admits the game through', () => {
    const catan = SHELF.find((g) => g.slug === 'catan')!;
    renderWithContext(<GameCard game={catan} />, '/?p=5');
    expect(screen.getByTitle('Play Catan').closest('a')).toHaveAttribute('href', '/rules/catan/5-6-player-extension');
  });

  it('keeps the Play arrow under the description for a game with add-ons, and no footer', () => {
    const { container } = renderWithContext(<GameCard game={{ ...deckGame, rules: 'card-deck' }} />);
    expect(screen.getByRole('link', { name: `Play ${deckGame.name}` })).toBeInTheDocument();
    expect(container.querySelector('.card-foot')).toBeNull();
  });

  it('shows no Play arrow, and no Rules search, for a game with no rulebook', () => {
    renderWithContext(<GameCard game={{ ...quickGame, rules: '' }} />);
    expect(screen.queryByTitle('Play Quick Game')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Rules for Quick Game')).not.toBeInTheDocument();
  });

  it.each([['Play 7 Wonders', sevenWondersGame, '/rules/7-wonders']])(
    "marks its %s link as leaving the list, so the page's Back returns to it",
    (title, game, pathname) => {
      const router = renderRouted(
        <FilterProvider>
          <GameCard game={game} />
        </FilterProvider>,
      );
      fireEvent.click(screen.getByTitle(title));
      expect(router.state.location).toMatchObject({ pathname, state: { fromList: true } });
    },
  );

  it('clicking a keyword pill dispatches TOGGLE_KEYWORD', () => {
    renderWithContext(<GameCard game={mediumGame} />);
    const pill = screen.getByText('Strategy');
    fireEvent.click(pill);
    // After clicking, the pill should be active (lit class)
    expect(pill).toHaveClass('lit');
  });

  it('puts the award trophy on the box art, last in the head so the name reads first, and frames the cover in gold', () => {
    renderWithContext(
      <GameCard game={{ ...quickGame, awards: [{ name: 'Mensa Select', year: 2009, result: 'Winner' }] }} />,
    );
    const head = document.querySelector('.card-head')!;
    const award = screen.getByRole('button', { name: 'Quick Game: 1 award, show which' });
    const art = screen.getByRole('img', { name: 'Quick Game box art' });
    // The art and the award share the corner, which follows the name and tags.
    expect(art.parentElement).toContainElement(award);
    expect(head.lastElementChild).toBe(art.parentElement);
    expect(art).toHaveClass('outline-gold');
    // Just the trophy: the count is in its name, not shown.
    expect(award).not.toHaveTextContent('1');
    expect(document.querySelector('.card-foot .awards')).toBeNull();
  });

  it("keeps the art's place empty, not a broken image, for a game with no art in this build", () => {
    const noArt = { ...quickGame, img: undefined };
    renderWithContext(<GameCard game={noArt} />);
    expect(screen.queryByRole('img', { name: 'Quick Game box art' })).not.toBeInTheDocument();
    expect(document.querySelector('.card-corner-img')).toHaveAttribute('aria-hidden', 'true');
  });

  describe('games inside a game', () => {
    const next = () => screen.getByRole('button', { name: /^Next: / });
    const sub = (n: number) => ({ ...speedSub, name: `Game ${n}`, slug: `game-${n}` });

    it('has no pager when nothing is inside', () => {
      renderWithContext(<GameCard game={quickGame} />);
      expect(screen.queryByRole('button', { name: /^Next: / })).not.toBeInTheDocument();
    });

    it('pages between the game and each game inside it, with dots named by them', () => {
      renderWithContext(<GameCard game={deckGame} />);
      expect(screen.getByRole('heading', { name: 'Deck' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Deck' })).toHaveAttribute('aria-current', 'true');
      fireEvent.click(next());
      expect(screen.getByRole('heading', { name: /Speed/ })).toBeInTheDocument();
      expect(screen.getByText('5 min')).toBeInTheDocument();
      expect(document.querySelector('.card-desc')).toHaveTextContent('Race to empty your hand.');
      expect(screen.getByRole('button', { name: 'Speed' })).toHaveAttribute('aria-current', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'President' }));
      expect(screen.getByRole('heading', { name: /President/ })).toBeInTheDocument();
    });

    it('wraps round from the last page to the first and back from the first to the last', () => {
      renderWithContext(<GameCard game={deckGame} />);
      fireEvent.click(screen.getByRole('button', { name: /^Previous: / }));
      expect(screen.getByRole('heading', { name: /President/ })).toBeInTheDocument();
      fireEvent.click(next());
      expect(screen.getByRole('heading', { name: 'Deck' })).toBeInTheDocument();
    });

    it('names the page a half of the cover leads to', () => {
      renderWithContext(<GameCard game={deckGame} />);
      expect(next()).toHaveAccessibleName('Next: Speed');
      expect(screen.getByRole('button', { name: /^Previous: / })).toHaveAccessibleName('Previous: President');
    });

    it('swipes or drags the picture between pages, and ignores a short drag', () => {
      const { container } = renderWithContext(<GameCard game={deckGame} />);
      const art = container.querySelector('.card-corner-img')!.parentElement!;
      const drag = (from: number, to: number) => {
        fireEvent.pointerDown(art, { clientX: from, button: 0 });
        fireEvent.pointerUp(art, { clientX: to, button: 0 });
      };
      drag(200, 190);
      expect(screen.getByRole('heading', { name: 'Deck' })).toBeInTheDocument();
      drag(200, 100);
      expect(screen.getByRole('heading', { name: /Speed/ })).toBeInTheDocument();
      drag(100, 200);
      expect(screen.getByRole('heading', { name: 'Deck' })).toBeInTheDocument();
    });

    it('counts a drag let go outside the picture, and keeps the browser from dragging the image', () => {
      const { container } = renderWithContext(<GameCard game={deckGame} />);
      const art = container.querySelector('.card-corner-img')!.parentElement!;
      expect(fireEvent.dragStart(art)).toBe(false);
      expect(art).toHaveClass('touch-pan-y');
      fireEvent.pointerDown(art, { clientX: 200, button: 0 });
      fireEvent.pointerUp(document.body, { clientX: 100, button: 0 });
      expect(screen.getByRole('heading', { name: /Speed/ })).toBeInTheDocument();
    });

    it('shows a counter instead of dots past four pages', () => {
      const many = { ...deckGame, subgames: [1, 2, 3, 4].map(sub) };
      renderWithContext(<GameCard game={many} />);
      expect(screen.getByText('1/5')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Game 1' })).not.toBeInTheDocument();
      fireEvent.click(next());
      expect(screen.getByText('2/5')).toBeInTheDocument();
    });

    it("keeps Play for the game itself on an add-on's page, which has no art, awards or difficulty of its own", () => {
      renderWithContext(
        <GameCard game={{ ...deckGame, weight: 2.4, awards: [{ name: 'A', year: 2000, result: 'Winner' }] }} />,
      );
      fireEvent.click(next());
      expect(screen.getByRole('link', { name: 'Play Deck' })).toBeInTheDocument();
      expect(screen.queryByText(/Difficulty/)).not.toBeInTheDocument();
      // A card game inside a deck is an option to play, not an expansion, so it carries no tag.
      expect(screen.queryByText(/expansion/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /award/ })).not.toBeInTheDocument();
    });

    it('pages only through the games that fit the filters, and has no pager when none do', () => {
      // Island fits an hour on its own; its 90-minute expansion doesn't.
      renderWithContext(<GameCard game={addonGame} />, '/?d=60');
      expect(screen.getByRole('heading', { name: 'Island' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Next: / })).not.toBeInTheDocument();
    });
  });

  it('shows Arriving in a calendar button beside the name, opened on a tap or a hover', () => {
    renderWithContext(<GameCard game={{ ...quickGame, arriving: '2027-12' }} />);
    const cal = screen.getByRole('button', { name: /Quick Game: arriving/ });
    expect(screen.queryByText(/^Arriving /)).not.toBeInTheDocument();
    fireEvent.click(cal);
    expect(screen.getByText(/^Arriving /)).toBeInTheDocument();
  });

  it('says soon for a game with no date', () => {
    renderWithContext(<GameCard game={{ ...quickGame, arriving: '' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Quick Game: arriving soon' }));
    expect(screen.getByText('Arriving soon')).toBeInTheDocument();
  });
});

describe('GameCard layout', () => {
  it('keeps its column and spans the same four rows, so the cards beside it keep their height', () => {
    const { container } = renderWithContext(<GameCard game={deckGame} />);
    const card = container.querySelector('.game-card')!;
    expect(card).toHaveClass('row-span-4');
    fireEvent.click(screen.getByRole('button', { name: /^More about/ }));
    // The pop-up is a dialog on the page, so the card keeps its place.
    expect(card).toHaveClass('row-span-4');
  });
});

describe('GameCard More', () => {
  it('sits in the description and opens the pop-up with the long write-up and awards, and closes it', () => {
    stubMatchMedia(false);
    const game: Game = {
      ...quickGame,
      detail: [{ heading: 'How it plays', body: 'Full rules story.' }],
      awards: [{ name: 'Mensa Select', year: 2009, result: 'Winner' }],
    };
    renderWithContext(<GameCard game={game} />);
    const more = screen.getByRole('button', { name: 'More about Quick Game' });
    expect(more.closest('.card-desc')).toHaveTextContent(quickGame.short);
    expect(more).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByText('Full rules story.')).not.toBeInTheDocument();

    fireEvent.click(more);
    const popup = screen.getByRole('dialog', { name: 'About Quick Game' });
    expect(popup).toHaveTextContent('Full rules story.');
    expect(popup.querySelector('.awards-list')).toHaveTextContent('Mensa Select');

    fireEvent.click(within(popup).getByRole('button', { name: 'Close' }));
    fireEvent.transitionEnd(popup);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('leaves out the Awards section for a game with none', () => {
    renderWithContext(<GameCard game={quickGame} />);
    fireEvent.click(screen.getByRole('button', { name: 'More about Quick Game' }));
    expect(screen.queryByRole('heading', { name: /^Awards/u })).not.toBeInTheDocument();
  });
});
