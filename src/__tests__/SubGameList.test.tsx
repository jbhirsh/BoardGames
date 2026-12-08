import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SubGameList from '../components/SubGameList';
import { FilterProvider } from '../context/FilterContext';
import { deckGame, addonGame } from './testData';
import type { Game } from '../data/types';
import { renderRouted } from './routed';
import { COLLECTION } from './helpers/collection';

type WithSubs = Game & { subgames: NonNullable<Game['subgames']> };

// The list sits inside a table row that toggles on click, so its links must
// stop the click there; a listener above the React root sees whatever leaks.
function renderList(game: Game, url = '/') {
  const onParentClick = vi.fn();
  document.addEventListener('click', onParentClick);
  listeners.push(onParentClick);
  render(
    <MemoryRouter initialEntries={[url]}>
      <FilterProvider>
        <SubGameList game={game as WithSubs} />
      </FilterProvider>
    </MemoryRouter>,
  );
  return { onParentClick };
}

const rows = () => screen.getAllByRole('listitem');

// A deck's games carry their own difficulty; an add-on doesn't.
describe('difficulty in the list', () => {
  it("shows each game's own and nothing for an add-on", () => {
    const deck = { ...deckGame, subgames: [{ ...deckGame.subgames![0], weight: 1.1 }, deckGame.subgames![1]] };
    renderList(deck);
    expect(within(rows()[0]).getByText(/Light · 1\.1/)).toHaveTextContent('Difficulty: Light · 1.1');
    expect(within(rows()[1]).queryByText(/Difficulty/)).not.toBeInTheDocument();
  });
});

const listeners: EventListener[] = [];
afterEach(() => {
  for (const l of listeners.splice(0)) document.removeEventListener('click', l);
  vi.restoreAllMocks();
});

describe('SubGameList', () => {
  it("shows each game's name, players, time and line, in order", () => {
    renderList(deckGame);
    expect(rows().map((r) => within(r).getByText(/Speed|President/).textContent)).toEqual(['Speed', 'President']);
    const speed = rows()[0];
    expect(speed).toHaveTextContent('2');
    expect(speed).toHaveTextContent('5 min');
    expect(speed).toHaveTextContent('Race to empty your hand.');
  });

  it("links each game to its tab on the parent's rules page", () => {
    renderList(deckGame);
    expect(screen.getByRole('link', { name: 'Speed rules' })).toHaveAttribute('href', '/rules/deck/speed');
    expect(screen.getByRole('link', { name: 'President rules' })).toHaveAttribute('href', '/rules/deck/president');
  });

  it("marks a game's rules link as leaving the list, so the page's Back returns to it", () => {
    const router = renderRouted(
      <FilterProvider>
        <SubGameList game={deckGame as WithSubs} />
      </FilterProvider>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Speed rules' }));
    expect(router.state.location).toMatchObject({ pathname: '/rules/deck/speed', state: { fromList: true } });
  });

  it('has no rules link for an add-on whose rules came in the box, and marks its kind', () => {
    renderList(addonGame);
    expect(screen.queryByRole('link', { name: 'Big Box rules' })).not.toBeInTheDocument();
    expect(screen.getByText('expansion')).toHaveClass('kind-chip', 'kind-expansion');
  });

  it("shows a game's own award wins, and no badge without any", () => {
    const game = {
      ...addonGame,
      subgames: [
        { ...addonGame.subgames![0], awards: [{ name: 'International Gamers Award', year: 2005, result: 'Winner' }] },
      ],
    };
    renderList(game);
    fireEvent.click(screen.getByRole('button', { name: 'Big Box: 1 award, show which' }));
    expect(screen.getByText(/International Gamers Award/)).toBeInTheDocument();
  });

  it("marks no kind on a deck's card games", () => {
    renderList(deckGame);
    expect(document.querySelector('.kind-chip')).toBeNull();
  });

  it("opens the game's video in a new tab without toggling the row around it", () => {
    const { onParentClick } = renderList(deckGame);
    const video = screen.getByRole('link', { name: 'Watch Speed tutorial on YouTube' });
    expect(video).toHaveAttribute('href', expect.stringContaining('how%20to%20play%20speed'));
    expect(video).toHaveAttribute('target', '_blank');
    expect(video).toHaveAttribute('rel', 'noopener noreferrer');
    fireEvent.click(video);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('links a game with a score pad to it, keeping the click from the row around it', () => {
    const cardDeck = COLLECTION.find((g) => g.slug === 'card-deck')!;
    const { onParentClick } = renderList(cardDeck);
    const pad = screen.getByRole('link', { name: 'Hearts score pad' });
    expect(pad).toHaveAttribute('href', '/score/card-deck/hearts');
    fireEvent.click(pad);
    expect(onParentClick).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Spoons score pad' })).not.toBeInTheDocument();
  });

  it('keeps a rules click from toggling the row around it', () => {
    const { onParentClick } = renderList(deckGame);
    fireEvent.click(screen.getByRole('link', { name: 'Speed rules' }));
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('lists only the games that fit the filters', () => {
    renderList(deckGame, '/?p=5');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('President');
    expect(screen.queryByText('Speed')).not.toBeInTheDocument();
  });

  describe('more about a game', () => {
    const fuller = {
      ...addonGame,
      subgames: [
        {
          ...addonGame.subgames![0],
          desc: 'Every piece doubled, and a sea to sail.',
          detail: [{ heading: 'What It Adds', body: 'Ships and a harbour.' }],
        },
      ],
    };

    it('opens in place to the full description and its sections, and closes again', () => {
      renderList(fuller);
      const more = screen.getByRole('button', { name: 'More about Big Box' });
      expect(more).toHaveTextContent('More');
      expect(more).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('Every piece doubled, and a sea to sail.')).not.toBeInTheDocument();

      fireEvent.click(more);
      const less = screen.getByRole('button', { name: 'Less about Big Box' });
      expect(less).toHaveAttribute('aria-expanded', 'true');
      const panel = document.getElementById(less.getAttribute('aria-controls')!)!;
      expect(panel).toBeVisible();
      expect(panel).toHaveTextContent('Every piece doubled, and a sea to sail.');
      expect(within(panel).getByRole('heading', { name: 'What It Adds' })).toBeInTheDocument();
      expect(panel).toHaveTextContent('Ships and a harbour.');

      fireEvent.click(less);
      expect(screen.getByRole('button', { name: 'More about Big Box' })).toHaveAttribute('aria-expanded', 'false');
      expect(panel).not.toBeVisible();
      expect(screen.queryByText('Ships and a harbour.')).not.toBeInTheDocument();
    });

    it('shows a description without sections', () => {
      const descOnly = { ...fuller, subgames: [{ ...fuller.subgames[0], detail: undefined }] };
      renderList(descOnly);
      fireEvent.click(screen.getByRole('button', { name: 'More about Big Box' }));
      expect(screen.getByText('Every piece doubled, and a sea to sail.')).toBeInTheDocument();
      expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    });

    it('shows sections without a description', () => {
      const detailOnly = { ...fuller, subgames: [{ ...fuller.subgames[0], desc: undefined }] };
      renderList(detailOnly);
      fireEvent.click(screen.getByRole('button', { name: 'More about Big Box' }));
      expect(screen.getByRole('heading', { name: 'What It Adds' })).toBeInTheDocument();
      expect(document.querySelector('.sub-desc')).toBeNull();
    });

    it('keeps the toggle from toggling the row around it', () => {
      const { onParentClick } = renderList(fuller);
      fireEvent.click(screen.getByRole('button', { name: 'More about Big Box' }));
      expect(onParentClick).not.toHaveBeenCalled();
    });

    it('has no toggle when there is nothing more to say', () => {
      renderList(deckGame);
      expect(screen.queryByRole('button', { name: /More about/ })).not.toBeInTheDocument();
    });
  });
});

describe('flat', () => {
  it('lists the games without a box each, a rule between them', () => {
    render(
      <MemoryRouter>
        <FilterProvider>
          <SubGameList game={deckGame as WithSubs} flat />
        </FilterProvider>
      </MemoryRouter>,
    );
    const items = screen.getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(1);
    for (const li of items) expect(li).not.toHaveClass('border');
    expect(items[1]).toHaveClass('not-first:border-t');
  });
  it('boxes each game on the surface by default, and on the page’s own colour inside a list row', () => {
    const { unmount } = render(
      <MemoryRouter>
        <FilterProvider>
          <SubGameList game={deckGame as WithSubs} />
        </FilterProvider>
      </MemoryRouter>,
    );
    for (const li of screen.getAllByRole('listitem')) {
      expect(li).toHaveClass('border', 'rounded-control', 'bg-surface');
      expect(li).not.toHaveClass('bg-bg');
      expect(li).not.toHaveClass('not-first:border-t');
    }
    unmount();
    render(
      <MemoryRouter>
        <FilterProvider>
          <SubGameList game={deckGame as WithSubs} inRow />
        </FilterProvider>
      </MemoryRouter>,
    );
    for (const li of screen.getAllByRole('listitem')) expect(li).toHaveClass('border', 'bg-bg');
  });

  it('shows no awards for a game that has none recorded', () => {
    const [first] = addonGame.subgames!;
    const bare = { ...first, awards: undefined };
    renderList({ ...addonGame, subgames: [bare] });
    expect(screen.queryByRole('button', { name: /award/ })).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).not.toHaveTextContent(/Stryker|award/i);
  });
});
