import { GamesFixture } from './helpers/GamesFixture';
import { WishlistFixture } from './helpers/WishlistFixture';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PhoneListView from '../components/PhoneListView';
import WishLine from '../components/WishLine';
import WishlistPhoneListView from '../components/WishlistPhoneListView';
import { FilterProvider } from '../context/FilterContext';
import { buttonIn, press } from './helpers/buttons';
import { THREE_GAMES, FEW_WISHES, WISHLIST } from './helpers/wishlist';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { WISHLIST_TYPES } from '../data/keywords';
import { groupItems } from '../utils/filterGames';
import { WISHLIST_TYPE_ORDER } from '../data/keywords';
import type { WishlistItem } from '../data/types';

function renderGames(url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <GamesFixture games={THREE_GAMES}>
        <FilterProvider>
          <WishlistFixture>
            <PhoneListView />
          </WishlistFixture>
        </FilterProvider>
      </GamesFixture>
    </MemoryRouter>,
  );
}

function renderWithFilter(ui: React.ReactNode) {
  return render(
    <MemoryRouter>
      <FilterProvider>
        <WishlistFixture>{ui}</WishlistFixture>
      </FilterProvider>
    </MemoryRouter>,
  );
}

describe('PhoneListView', () => {
  it('lists a line a game: its name over its players, time and difficulty, then its tags', () => {
    renderGames();
    const line = screen.getByRole('heading', { level: 3, name: 'Azul' }).closest('li')!;
    expect(line).toHaveAttribute('id', 'game-azul');
    // The fixture's made-up weight word (helpers/wishlist); real weights
    // come from the query.
    const azul = THREE_GAMES.find((g) => g.slug === 'azul')!;
    expect(azul.weight).toBe(2.4);
    expect(line.querySelector('.line-meta')).toHaveTextContent('2–4 30–45 minDifficulty: Medium');
    // Play is the right arrow; tools are in the tap-opened pop-up.
    expect(within(line).getByRole('link', { name: 'Play Azul' })).toBeInTheDocument();
    expect(line.querySelector('.card-kw')).toHaveTextContent('Abstract');
  });

  it('opens a line in a pop-up with the write-up, dots for its add-ons and Play, and a tag there is only a label', () => {
    stubMatchMedia(true); // reduced motion: the pop-up closes at once
    renderGames();
    fireEvent.click(buttonIn(document, 'More about Catan'));
    const popup = screen.getByLabelText('About Catan', { selector: '[role="dialog"]' });
    expect(within(popup).getByLabelText('Versions', { selector: '[role="group"]' })).toBeInTheDocument();
    expect(within(popup).queryByRole('link', { name: /Watch Catan tutorial/ })).not.toBeInTheDocument();
    expect(within(popup).getAllByRole('link', { name: 'Play Catan' })).toHaveLength(1);
    expect(within(popup).queryByRole('button', { name: /Abstract|Strategy/ })).toBeNull();
  });

  it('opens one line at a time', () => {
    stubMatchMedia(true); // reduced motion: the pop-up closes at once
    renderGames();
    fireEvent.click(buttonIn(document, 'More about Catan'));
    const catan = screen.getByText('Catan', { selector: 'h3 *, h3' }).closest('li')!;
    expect(catan).toHaveClass('open');
    press(screen.getByLabelText('About Catan', { selector: '[role="dialog"]' }), 'Close');
    fireEvent.click(buttonIn(document, 'More about Azul'));
    expect(catan).not.toHaveClass('open');
    expect(buttonIn(document, 'More about Azul')).toHaveAttribute('aria-expanded', 'true');
  });

  it("groups lines under the grid's headings, and says when nothing fits", () => {
    const { unmount } = renderGames('/?s=group');
    expect(document.querySelectorAll('.group-hd').length).toBeGreaterThan(1);
    expect(document.querySelectorAll('.lines').length).toBe(document.querySelectorAll('.group-hd').length);
    unmount();
    renderGames('/?q=zzzzzz');
    expect(document.querySelector('.lines')).toBeNull();
    expect(screen.getByRole('button', { name: /Clear/ })).toBeInTheDocument();
  });
});

describe('WishLine', () => {
  const plain: WishlistItem = {
    ...WISHLIST[0],
    img: undefined,
    players: '',
    dur: '',
    desc: 'A plain one. With more.',
    short: undefined,
  };

  it("stands a blank in for missing art, and the blurb's first sentence for missing players and time", () => {
    const { container } = renderWithFilter(
      <ul>
        <WishLine
          item={plain}
          voteCount={0}
          voted={false}
          onVote={() => {}}
          isOpen={false}
          onToggle={() => {}}
          headingLevel={4}
        />
      </ul>,
    );
    expect(container.querySelector('.line-art--none')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 4, name: plain.name })).toBeInTheDocument();
    expect(container.querySelector('.line-meta')).toHaveTextContent('A plain one.');
  });

  function renderLine(item: WishlistItem) {
    return renderWithFilter(
      <ul>
        <WishLine
          item={item}
          voteCount={0}
          voted={false}
          onVote={() => {}}
          isOpen={false}
          onToggle={() => {}}
          headingLevel={4}
        />
      </ul>,
    );
  }

  it("says its players, time and difficulty as a game's line does", () => {
    const { container } = renderLine({ ...plain, players: '2–4', dur: '25 min', weight: 1.82 });
    const meta = container.querySelector('.line-meta')!;
    expect(meta).toHaveTextContent('2–4 25 minDifficulty: Light');
    expect(meta.querySelectorAll('svg')).toHaveLength(3);
  });

  it('leaves out what it lacks: one player, no time or no difficulty', () => {
    const { container, unmount } = renderLine({ ...plain, players: '1', dur: '', weight: 3.4 });
    expect(container.querySelector('.line-meta')).toHaveTextContent(/^1Difficulty: Heavy/);
    unmount();
    renderLine({ ...plain, players: '', dur: '45 min', weight: undefined });
    expect(document.querySelector('.line-meta')).toHaveTextContent(/^45 min$/);
  });

  it('shows its tags in a line, the shortest first, inside the open pop-up', () => {
    const item: WishlistItem = { ...plain, kw: ['party', 'word', 'abstract'] };
    renderWithFilter(
      <ul>
        <WishLine
          item={item}
          voteCount={0}
          voted={false}
          onVote={() => {}}
          isOpen
          onToggle={() => {}}
          headingLevel={4}
        />
      </ul>,
    );
    const tags = within(screen.getByRole('dialog')).getByRole('list', { name: 'Keywords' });
    expect(
      within(tags)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Word', 'Party', 'Abstract']);
  });

  it('draws no tag list for an entry without tags', () => {
    const { container } = renderLine({ ...plain, kw: [] });
    expect(container.querySelector('.card-kw')).toBeNull();
  });

  it('votes without toggling the line', () => {
    const onVote = vi.fn();
    const onToggle = vi.fn();
    renderWithFilter(
      <ul>
        <WishLine
          item={WISHLIST[0]}
          voteCount={2}
          voted={false}
          onVote={onVote}
          isOpen={false}
          onToggle={onToggle}
          headingLevel={3}
        />
      </ul>,
    );
    fireEvent.click(screen.getByRole('button', { name: `Vote for ${WISHLIST[0].name} (2 votes)` }));
    expect(onVote).toHaveBeenCalledWith(WISHLIST[0].id);
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: `More about ${WISHLIST[0].name}` }));
    expect(onToggle).toHaveBeenCalledWith(WISHLIST[0].id, `wish-${WISHLIST[0].id}`);
  });
});

describe('WishlistPhoneListView', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('puts each group under its heading, entries a level below, and opens one at a time', () => {
    const groups = groupItems(FEW_WISHES, WISHLIST_TYPE_ORDER, (w) => w.type)
      .slice(0, 2)
      .map((g) => ({ ...g, items: g.items.slice(0, 2) }));
    // Two groups under one key would make React warn.
    const warned = vi.spyOn(console, 'error');
    renderWithFilter(
      <WishlistPhoneListView
        groups={groups}
        families={new Map()}
        counts={{}}
        myVotes={new Set()}
        onVote={() => {}}
        disabled={false}
      />,
    );
    const first = groups[0];
    expect(screen.getByRole('heading', { level: 3, name: WISHLIST_TYPES[first.key!] })).toBeInTheDocument();
    const [a, b] = first.items;
    expect(screen.getByRole('heading', { level: 4, name: a.name })).toBeInTheDocument();
    press(document, `More about ${a.name}`);
    press(document, `More about ${b.name}`);
    expect(buttonIn(document, `More about ${a.name}`)).toHaveAttribute('aria-expanded', 'false');
    press(document, `More about ${b.name}`);
    expect(buttonIn(document, `More about ${b.name}`)).toBeInTheDocument();
    expect(warned).not.toHaveBeenCalled();
  });

  it('shows each entry its own votes, and none as no votes', () => {
    renderWithFilter(
      <WishlistPhoneListView
        groups={[{ key: null, items: WISHLIST.slice(0, 2) }]}
        families={new Map()}
        counts={{ [WISHLIST[0].id]: 3 }}
        myVotes={new Set()}
        onVote={() => {}}
        disabled={false}
      />,
    );
    expect(
      screen.getByRole('button', { name: new RegExp(`^Vote for ${WISHLIST[0].name} \\(3 votes\\)`) }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: new RegExp(`^Vote for ${WISHLIST[1].name}\\b`) })).not.toHaveTextContent(
      /[1-9]/,
    );
  });

  it('lists a flat list at h3', () => {
    renderWithFilter(
      <WishlistPhoneListView
        groups={[{ key: null, items: WISHLIST.slice(0, 2) }]}
        families={new Map()}
        counts={{}}
        myVotes={new Set()}
        onVote={() => {}}
        disabled={false}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: WISHLIST[0].name })).toBeInTheDocument();
    expect(document.querySelector('.group-hd')).toBeNull();
  });
});
