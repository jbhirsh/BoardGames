import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { AuthContext } from '../context/authContextValue';
import { MemoryRouter } from 'react-router';
import WishlistCard from '../components/WishlistCard';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';
import type { WishlistItem } from '../data/types';
import { loaded } from './helpers/loaded';
// Loaded with the file, as the pencil's tests are not about its load.
import '../components/EditGameSheet';

const testItem: WishlistItem = {
  source: 'curated',
  blurb: '',
  id: 'test-wishlist-game',
  name: 'Test Wishlist Game',
  desc: 'A great game to add.',
  yt: 'test wishlist game review',
  players: '2–4',
  type: 'strategy',
  min: 2,
  max: 4,
  dur: '30 min',
  mins: 30,
  kw: ['strategy', 'card-game'],
  awards: [{ name: 'Spiel des Jahres', year: 2020, result: 'Winner' }],
};

type Props = React.ComponentProps<typeof WishlistCard>;

function KeywordProbe() {
  const { state } = useFilter();
  return <output>{[...state.keywords].join(',')}</output>;
}

function renderCard(overrides: Partial<Props> = {}, { admin = false } = {}) {
  const props: Props = { item: testItem, voteCount: 0, voted: false, onVote: () => {}, ...overrides };
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={{ admin, loaded: true, refresh: async () => {} }}>
        <FilterProvider>
          <WishlistCard {...props} />
          <KeywordProbe />
        </FilterProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

describe('WishlistCard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is built on the collection card: name, meta, keyword pills, description', () => {
    const { container } = renderCard();
    expect(container.querySelector('.game-card')).toHaveAttribute('data-item-id', 'test-wishlist-game');
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Test Wishlist Game');
    expect(container.querySelector('.card-desc')).toHaveTextContent('A great game to add.');
    expect(screen.getByText('2–4')).toHaveClass('cmeta');
    expect(screen.getByText('30 min')).toHaveClass('cmeta');
    // Keywords toggle the keyword filter, like the collection's pills.
    const pills = screen.getAllByRole('button', { pressed: false }).filter((b) => b.classList.contains('kw-pill'));
    expect(pills.map((p) => p.textContent)).toEqual(['Cards', 'Strategy']);
    fireEvent.click(pills[1]);
    expect(screen.getByRole('status')).toHaveTextContent('strategy');
  });

  it('puts the trophy on the box art when there are wins, and none when there are not', () => {
    const { unmount } = renderCard({ item: { ...testItem, img: '/images/wishlist/x.jpg' } });
    const art = screen.getByRole('img', { name: 'Test Wishlist Game box art' });
    expect(art.parentElement).toContainElement(screen.getByRole('button', { name: /1 award, show which/ }));
    unmount();
    renderCard({ item: { ...testItem, awards: [] } });
    expect(screen.queryByRole('button', { name: /award/ })).toBeNull();
  });

  it('uses an h4 by default and an h3 when asked, so flat lists keep heading order', () => {
    const { unmount } = renderCard();
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Test Wishlist Game');
    unmount();
    renderCard({ headingLevel: 3 });
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Test Wishlist Game');
  });

  it("shows BoardGameGeek's difficulty beside the players and time, as a collection card does", () => {
    renderCard({ item: { ...testItem, weight: 2.23 } });
    expect(screen.getByText('Difficulty: Medium')).toBeInTheDocument();
  });

  it('omits the play time, the players and the keyword pills when the entry lacks them', () => {
    const { container } = renderCard({ item: { ...testItem, dur: '', players: '', kw: [], awards: [] } });
    expect(screen.queryByText('30 min')).not.toBeInTheDocument();
    expect(screen.queryByText('2–4')).not.toBeInTheDocument();
    expect(container.querySelector('.kw-pill')).toBeNull();
  });

  it("shows box art in the card's corner when the entry has some, and keeps the place when it has none", () => {
    const { unmount } = renderCard({ item: { ...testItem, img: '/images/wishlist/x.jpg' } });
    expect(screen.getByRole('img', { name: 'Test Wishlist Game box art' })).toHaveClass('card-corner-img');
    unmount();
    renderCard();
    expect(screen.queryByRole('img', { name: /box art/ })).not.toBeInTheDocument();
  });

  it('leaves the suggester off the card (it lives on the detail page)', () => {
    renderCard({ item: { ...testItem, suggestedBy: 'Dana' } });
    expect(screen.queryByText(/Suggested by/)).not.toBeInTheDocument();
  });

  it('shows the small vote heart, fires onVote, and reflects a cast vote', () => {
    const onVote = vi.fn();
    const { unmount } = renderCard({ onVote, voteCount: 3 });
    const btn = screen.getByRole('button', { name: 'Vote for Test Wishlist Game (3 votes)' });
    expect(btn).toHaveTextContent('3');
    fireEvent.click(btn);
    expect(onVote).toHaveBeenCalledOnce();
    expect(onVote).toHaveBeenCalledWith('test-wishlist-game');
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    renderCard({ voted: true, voteCount: 1 });
    expect(screen.getByRole('button', { name: 'Voted for Test Wishlist Game (1 vote)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows no count on an empty heart', () => {
    renderCard();
    expect(
      screen
        .getByRole('button', { name: 'Vote for Test Wishlist Game (0 votes)' })
        .querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^$/);
  });

  it('disables the vote heart when asked', () => {
    renderCard({ disabled: true });
    expect(screen.getByRole('button', { name: /Vote for/ })).toBeDisabled();
  });

  it("opens the game's own page from a small arrow beside the heart, and has no Buy or Tutorial", () => {
    renderCard();
    const arrow = screen.getByRole('link', { name: 'Open page for Test Wishlist Game' });
    expect(arrow).toHaveAttribute('href', '/wish/test-wishlist-game');
    expect(screen.queryByRole('link', { name: /YouTube|Amazon/ })).toBeNull();
  });

  it("puts the owner's pencil on the box art, or in the corner of an art-less head, and no bin", () => {
    renderCard({ item: { ...testItem, img: '/art.webp' } }, { admin: true });
    expect(screen.getByRole('button', { name: 'Edit Test Wishlist Game' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    cleanup();
    renderCard({}, { admin: true });
    expect(screen.getByRole('button', { name: 'Edit Test Wishlist Game' })).toBeInTheDocument();
  });

  it("opens the edit sheet from the owner's pencil", async () => {
    renderCard({ item: { ...testItem, img: '/art.webp' } }, { admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Test Wishlist Game' }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows a visitor no pencil', () => {
    renderCard({ item: { ...testItem, img: '/art.webp' } });
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
  });

  it('opens a pop-up with the whole description on a tap, and its bar holds Vote and the page arrow only', () => {
    const long = {
      ...testItem,
      desc: 'Draft tiles to build a palace. Score walls, gardens and towers. Ends after the fourth season.',
    };
    renderCard({ item: long });
    const more = screen.getByRole('button', { name: 'More about Test Wishlist Game' });
    expect(more).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(more);
    const dialog = screen.getByRole('dialog', { name: 'About Test Wishlist Game' });
    expect(dialog).toHaveTextContent(/Ends after the fourth season\./);
    expect(within(dialog).getByRole('button', { name: /Vote for Test Wishlist Game/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Open page for Test Wishlist Game' })).toHaveAttribute(
      'href',
      '/wish/test-wishlist-game',
    );
    expect(within(dialog).queryByRole('link', { name: /YouTube|Amazon/ })).toBeNull();
  });

  describe('a family', () => {
    const second: WishlistItem = {
      ...testItem,
      id: 'second',
      name: 'Second Game',
      desc: 'Another one.',
      expands: 'Test Wishlist Game',
      expandsKind: 'version',
    };
    const family = { pages: [testItem, second], counts: { second: 3 }, myVotes: new Set(['second']) };

    it('is one card with a dot a page, opening on the first game', () => {
      renderCard({ family });
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(1);
      expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Test Wishlist Game');
      expect(screen.getByRole('button', { name: 'Second Game' })).toBeInTheDocument();
    });

    it('turns to the other game with its name, text and its own vote', () => {
      const onVote = vi.fn();
      renderCard({ family, onVote });
      fireEvent.click(screen.getByRole('button', { name: 'Second Game' }));
      expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Second Game');
      expect(screen.getByText('Another one.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Voted for Second Game \(3 votes\)/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Voted for Second Game/ }));
      expect(onVote).toHaveBeenCalledWith('second');
    });

    it('opens its pop-up on the page the card was turned to, tagged as a version', () => {
      renderCard({ family });
      fireEvent.click(screen.getByRole('button', { name: 'Second Game' }));
      fireEvent.click(screen.getByRole('button', { name: /More about Second Game/ }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Second Game');
      expect(within(dialog).getByText('version')).toBeInTheDocument();
      expect(within(dialog).queryByText('Version of Test Wishlist Game')).not.toBeInTheDocument();
      fireEvent.click(
        within(within(dialog).getByRole('group', { name: 'Versions' })).getByRole('button', {
          name: 'Test Wishlist Game',
        }),
      );
      expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent('Test Wishlist Game');
    });
  });
});
