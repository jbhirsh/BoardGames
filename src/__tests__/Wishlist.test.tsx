import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import Wishlist from '../components/Wishlist';
import { FilterProvider } from '../context/FilterContext';
import { WishlistProvider } from '../context/WishlistContext';
import { GamesProvider } from '../context/GamesContext';
import { AuthContext } from '../context/authContextValue';
import { useFilter } from '../context/useFilter';
import { WISHLIST, gamesAnswer, suggested } from './helpers/wishlist';
import { WISHLIST_TYPES, WISHLIST_TYPE_ORDER } from '../data/keywords';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { operations, stubGraphql } from './helpers/graphqlFetch';

type Suggested = { id: string; game: string; name: string; note: string };

/**
 * The API for the wishlist: stored vote counts and this browser's votes,
 * approved suggestions, the owner's queue, and what a vote's count becomes.
 */
function mockVotes(
  counts: Record<string, number>,
  myVotes: string[] = [],
  suggestions: Suggested[] = [],
  { pending = [] as Suggested[], voted = 1 } = {},
) {
  return stubGraphql({
    Games: () =>
      gamesAnswer(suggestions.map((s) => suggested({ id: s.id, name: s.game, suggestedBy: s.name, note: s.note }))),
    PendingSuggestions: () => ({ pendingSuggestions: pending }),
    PreviewGame: () => ({ previewGame: { outcome: 'NO_MATCH', details: null } }),
    WishlistVotes: ({ ids }) => ({
      wishlistVotes: {
        counts: (ids as string[]).map((id) => ({ id, count: counts[id] ?? 0 })),
        myVotes: myVotes.filter((id) => (ids as string[]).includes(id)),
      },
    }),
    Vote: () => ({ vote: { count: voted } }),
  });
}

function renderWishlist(url = '/?c=want', hidden = false, admin = false) {
  const auth = {
    admin,
    loaded: true,
    refresh: vi.fn(async () => {}),
  };
  return render(
    <MemoryRouter initialEntries={[url]}>
      <GamesProvider>
        <FilterProvider>
          <AuthContext.Provider value={auth}>
            <WishlistProvider>
              <Wishlist hidden={hidden} />
            </WishlistProvider>
          </AuthContext.Provider>
        </FilterProvider>
      </GamesProvider>
    </MemoryRouter>,
  );
}

describe('Wishlist', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('wishlist:anonId', 'anon-testtest');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("says the wishlist didn't load when the games query fails with nothing saved, and tries again", async () => {
    let fail = true;
    stubGraphql({
      Games: () => {
        if (fail) throw new TypeError('Failed to fetch');
        return gamesAnswer();
      },
      WishlistVotes: ({ ids }) => ({
        wishlistVotes: { counts: (ids as string[]).map((id) => ({ id, count: 0 })), myVotes: [] },
      }),
    });
    renderWishlist();
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent("The wishlist didn't load.");
    // Not an empty list, nor "no games match", nor a count of none.
    expect(screen.queryByText(/0 games/)).toBeNull();
    expect(screen.queryByText(WISHLIST[0].name)).toBeNull();
    fail = false;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    await screen.findByText(WISHLIST[0].name);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders all wishlist items in the default list layout', async () => {
    mockVotes({});
    renderWishlist();
    await screen.findByText(WISHLIST[0].name);
    for (const item of WISHLIST) {
      // Scoped to the item's own rows: the same check, but each lookup walks
      // one entry rather than the whole list, which grows with every entry.
      const row = document.querySelector(`[data-item-id="${item.id}"]`) as HTMLElement;
      expect(within(row).getByText(item.name)).toBeInTheDocument();
      // The full description sits in the expandable detail, the next table row.
      expect(within(row.nextElementSibling as HTMLElement).getByText(item.desc)).toBeInTheDocument();
    }
  });

  it('shows vote counts next to each item', async () => {
    const counts = Object.fromEntries(WISHLIST.map((w, i) => [w.id, i + 1]));
    mockVotes(counts);
    renderWishlist();
    await screen.findByText(WISHLIST[0].name);
    await waitFor(() => {
      for (const item of WISHLIST) {
        // Match the full label: an unanchored prefix would also hit an item
        // whose name extends this one (e.g. a base game and its expansion).
        // Scoped to the item's own row so the accessible-name computation
        // covers a handful of elements, not every control on the page.
        const n = counts[item.id];
        const row = document.querySelector(`[data-item-id="${item.id}"]`) as HTMLElement;
        const btn = within(row).getByRole('button', {
          name: `Vote for ${item.name} (${n} ${n === 1 ? 'vote' : 'votes'})`,
        });
        expect(btn).toHaveTextContent(String(n));
      }
    });
  });

  const expectedGroups = WISHLIST_TYPE_ORDER.filter((t) => WISHLIST.some((w) => w.type === t)).map(
    (t) => WISHLIST_TYPES[t],
  );

  it('groups the grid by type under the group sort, in the configured type order', async () => {
    mockVotes({});
    renderWishlist('/?c=want&s=group&v=grid');
    await screen.findByText(WISHLIST[0].name);

    // Group headings only: the suggestion form has its own h3.
    const headings = Array.from(document.querySelectorAll('.group-hd')).map((h) => h.textContent);
    expect(headings).toEqual(expectedGroups);

    // Every card rendered under a group heading has that group's type.
    for (const group of document.querySelectorAll('.wish-group')) {
      const label = group.querySelector('h3')!.textContent;
      const ids = Array.from(group.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        expect(WISHLIST_TYPES[WISHLIST.find((w) => w.id === id)!.type]).toBe(label);
      }
    }
  });

  it("groups the table by type with the collection's group rows, and each row belongs to its group", async () => {
    mockVotes({});
    renderWishlist('/?c=want&s=group');
    await screen.findByText(WISHLIST[0].name);
    const rows = Array.from(document.querySelectorAll('tbody tr.list-group-row, tbody tr.game-row'));
    const labels = rows.filter((r) => r.classList.contains('list-group-row')).map((r) => r.textContent);
    expect(labels).toEqual(expectedGroups);
    let current: string | null = null;
    for (const row of rows) {
      if (row.classList.contains('list-group-row')) {
        current = row.textContent;
        continue;
      }
      const id = row.getAttribute('data-item-id')!;
      expect(WISHLIST_TYPES[WISHLIST.find((w) => w.id === id)!.type]).toBe(current);
    }
  });

  it('sorts items within a group by vote count under the group sort, highest first', async () => {
    const byId = Object.fromEntries(WISHLIST.map((w, i) => [w.id, WISHLIST.length - i]));
    // Give the last item of the first group the top score so sort has work to do.
    const firstType = WISHLIST_TYPE_ORDER.find((t) => WISHLIST.some((w) => w.type === t))!;
    const inGroup = WISHLIST.filter((w) => w.type === firstType);
    const star = inGroup[inGroup.length - 1];
    const counts: Record<string, number> = {};
    WISHLIST.forEach((w) => {
      counts[w.id] = w.id === star.id ? 999 : byId[w.id];
    });
    mockVotes(counts);
    renderWishlist('/?c=want&s=group&v=grid');

    await waitFor(() => {
      const first = screen.getAllByRole('heading', { level: 4 })[0]?.textContent;
      expect(first).toBe(star.name);
    });
    const names = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    // The rest of that group follows in descending vote order.
    const groupNames = names.slice(0, inGroup.length);
    const groupCounts = groupNames.map((n) => counts[WISHLIST.find((w) => w.name === n)!.id]);
    expect(groupCounts).toEqual([...groupCounts].sort((a, b) => b - a));
  });

  it('orders each group by a column sort clicked on top of the group sort', async () => {
    mockVotes({});
    renderWishlist('/?c=want&s=group');
    await screen.findByText(WISHLIST[0].name);
    const name = screen.getByRole('columnheader', { name: /^Name/ });
    fireEvent.click(name);
    fireEvent.click(name);
    expect(name).toHaveClass('sort-desc');
    const rows = Array.from(document.querySelectorAll('tbody tr.list-group-row, tbody tr.game-row'));
    expect(rows.filter((r) => r.classList.contains('list-group-row')).map((r) => r.textContent)).toEqual(
      expectedGroups,
    );
    let group: string[] = [];
    const groups: string[][] = [];
    for (const row of rows) {
      if (row.classList.contains('list-group-row')) {
        group = [];
        groups.push(group);
        continue;
      }
      group.push(row.querySelector('.col-name-wrap .col-name')!.textContent ?? '');
    }
    for (const names of groups) expect(names).toEqual([...names].sort((a, b) => b.localeCompare(a)));
  });

  it('lists items flat in A to Z order under the default sort, in both layouts', async () => {
    mockVotes({});
    const { unmount } = renderWishlist();
    await screen.findByText(WISHLIST[0].name);
    expect(document.querySelectorAll('.list-group-row')).toHaveLength(0);
    const rowNames = Array.from(document.querySelectorAll('tr.game-row .col-name-wrap .col-name')).map(
      (n) => n.textContent ?? '',
    );
    expect(rowNames).toEqual([...rowNames].sort((a, b) => a.localeCompare(b)));
    unmount();

    renderWishlist('/?c=want&v=grid');
    await screen.findByText(WISHLIST[0].name);
    expect(document.querySelectorAll('.group-hd')).toHaveLength(0);
    // Flat grid: card headings sit directly under the section h2, so they are h3.
    const names = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent ?? '')
      .filter((n) => n !== 'Suggest a game');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('applies the filter bar: search, players, and an empty state with a clear button', async () => {
    mockVotes({});
    renderWishlist('/?c=want&q=wingspan');
    await screen.findByText('Wingspan');
    expect(screen.queryByText('Splendor')).not.toBeInTheDocument();
    expect(screen.getByText(/\b2 games\b/)).toBeInTheDocument();
    cleanup();

    mockVotes({});
    renderWishlist('/?c=want&p=12');
    await screen.findByText('Wavelength');
    expect(screen.queryByText('Lost Cities')).not.toBeInTheDocument();
    cleanup();

    mockVotes({});
    renderWishlist('/?c=want&q=zzzz-no-such-game');
    await screen.findByText('No wishlist games match your filters.');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await screen.findByText(WISHLIST[0].name);
  });

  it('switches to list layout when the filter view is set to list', async () => {
    mockVotes({});
    function ViewToggleTest() {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_VIEW', payload: 'grid' })}>grid</button>
          <button onClick={() => dispatch({ type: 'SET_VIEW', payload: 'list' })}>list</button>
          <Wishlist />
        </>
      );
    }
    const { container } = render(
      <MemoryRouter initialEntries={['/?c=want']}>
        <GamesProvider>
          <FilterProvider>
            <WishlistProvider>
              <ViewToggleTest />
            </WishlistProvider>
          </FilterProvider>
        </GamesProvider>
      </MemoryRouter>,
    );

    await screen.findByText(WISHLIST[0].name);
    // Default view is 'list' per initialFilterState: the collection's table.
    expect(container.querySelector('.table-wrap table.games-list')).toBeInTheDocument();
    expect(container.querySelector('thead')).toHaveTextContent('Votes');

    fireEvent.click(screen.getByText('grid'));
    expect(container.querySelector('.games-grid.wish-grid')).toBeInTheDocument();
    expect(container.querySelector('.table-wrap')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('list'));
    expect(container.querySelector('.table-wrap')).toBeInTheDocument();
  });

  it('lists a line an entry on a phone, and cards for the grid', async () => {
    stubMatchMedia(true);
    try {
      mockVotes({});
      renderWishlist('/?c=want');
      await screen.findByText(WISHLIST[0].name);
      expect(document.querySelector('table.games-list')).toBeNull();
      expect(document.querySelector('.lines [data-testid="wishlist-item"]')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Show as cards' }));
      expect(document.querySelector('.wish-grid .wish-card')).not.toBeNull();
      expect(document.querySelector('.lines')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('on a phone, puts Share in the heading as an icon, and leaves Suggest to the bar', async () => {
    stubMatchMedia(true);
    try {
      mockVotes({});
      renderWishlist('/?c=want');
      const share = await screen.findByRole('button', { name: 'Share wishlist' });
      expect(share.closest('.sec-hd')).not.toBeNull();
      expect(share).toHaveTextContent('');
      // Before the rows-or-cards switch.
      expect(share.nextElementSibling).toBe(screen.getByRole('button', { name: 'Show as cards' }));
      expect(screen.queryByRole('button', { name: 'Suggest a game' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'We own' })).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("votes from a phone's line without opening it, and opens it to show the rest", async () => {
    stubMatchMedia(true);
    try {
      const fetchSpy = mockVotes({});
      renderWishlist('/?c=want');
      const item = WISHLIST[0];
      await screen.findByText(item.name);
      const vote = await screen.findByRole('button', { name: `Vote for ${item.name} (0 votes)` });
      await waitFor(() => expect(vote).toBeEnabled());
      fireEvent.click(vote);
      await waitFor(() => expect(operations(fetchSpy).some((op) => op.operationName === 'Vote')).toBe(true));
      const toggle = screen.getByRole('button', { name: `Show details for ${item.name}` });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(toggle);
      expect(screen.getByRole('button', { name: `Hide details for ${item.name}` })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      fireEvent.click(screen.getByRole('button', { name: `Hide details for ${item.name}` }));
      expect(screen.getByRole('button', { name: `Show details for ${item.name}` })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('POSTs a vote when the vote button is clicked', async () => {
    const fetchSpy = mockVotes({ [WISHLIST[0].id]: 0 });
    const votes = () => operations(fetchSpy).filter((o) => o.operationName === 'Vote');

    renderWishlist();
    await screen.findByText(WISHLIST[0].name);

    const item = screen
      .getAllByTestId('wishlist-item')
      .find((el) => el.getAttribute('data-item-id') === WISHLIST[0].id)!;
    const voteBtn = within(item).getByRole('button', { name: /Vote for/ });
    await waitFor(() => expect(voteBtn).toBeEnabled());

    fireEvent.click(voteBtn);

    await waitFor(() => expect(votes()).toHaveLength(1));
    expect(votes()[0].variables).toMatchObject({ itemId: WISHLIST[0].id, vote: 1 });
  });

  it('renders approved friend suggestions in their own group with the suggester credited', async () => {
    const fetchSpy = mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: 'Mean fun' }]);
    renderWishlist('/?c=want&s=group&v=grid');
    await waitFor(() => expect(screen.getByText('Root')).toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 3, name: 'Suggested by friends' })).toBeInTheDocument();
    expect(screen.getByText('Suggested by Alex')).toBeInTheDocument();
    expect(screen.getByText('“Mean fun”')).toBeInTheDocument();
    expect(screen.getByText(`${WISHLIST.length + 1} games`)).toBeInTheDocument();
    // Votes were requested for the suggestion too. The request goes out
    // from a passive effect after the body mounts, so wait for it rather
    // than reading the calls the instant the name appears.
    const voteCall = () => operations(fetchSpy).find((o) => o.operationName === 'WishlistVotes');
    await waitFor(() => expect(voteCall()).toBeDefined());
    expect(voteCall()?.variables.ids).toContain('sug-abc123');
  });

  it('shows no count and no entries while the games query is still out', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    renderWishlist(`/?c=want&q=${encodeURIComponent(WISHLIST[0].name)}`);
    expect(screen.queryByText(/^\d+ games?$/)).not.toBeInTheDocument();
    expect(screen.queryByText(WISHLIST[0].name)).not.toBeInTheDocument();
  });

  it('hides itself and drops the anchor id when the collection is showing', async () => {
    mockVotes({});
    const { container } = renderWishlist('/', true);
    const section = container.querySelector('section.wishlist')!;
    expect(section).toHaveAttribute('hidden');
    expect(section).not.toHaveAttribute('id');
    expect(await screen.findByText(WISHLIST[0].name)).not.toBeVisible();
  });

  it('shows the suggestion form but no owner tools when signed out', async () => {
    mockVotes({});
    renderWishlist();
    expect(await screen.findByRole('form', { name: 'Suggest a game' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Owner tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
  });

  it("shows the owner tools and every entry's controls when signed in", async () => {
    mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: '' }], {
      pending: [{ id: 'sug-p', game: 'Ark Nova', name: 'Sam', note: '' }],
    });
    renderWishlist('/?c=want', false, true);
    expect(await screen.findByRole('region', { name: 'Owner tools' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Approve Ark Nova' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Edit Root' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Root' })).toBeInTheDocument();
    // The entries once written into the site's code too.
    expect(screen.getAllByRole('button', { name: `Edit ${WISHLIST[0].name}` }).length).toBeGreaterThan(0);
  });
});

describe('Wishlist engagement', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('wishlist:anonId', 'anon-testtest');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('sorts by most votes, ties in name order, as one flat list', async () => {
    mockVotes({ splendor: 3, wingspan: 5, 'lost-cities': 3 });
    renderWishlist('/?c=want&s=votes&v=grid');
    // Polled in Wingspan's own card: a role query over all 39 takes up to
    // half a second, and on a loaded machine the 3 s wait fitted too few.
    await waitFor(() => {
      const card = document.querySelector<HTMLElement>('[data-item-id="wingspan"]');
      expect(card && within(card).getByRole('button', { name: 'Vote for Wingspan (5 votes)' })).toBeInTheDocument();
    });
    const ids = Array.from(document.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
    expect(ids.slice(0, 3)).toEqual(['wingspan', 'lost-cities', 'splendor']);
    // The rest, unvoted, follow A→Z.
    const rest = ids.slice(3).map((id) => WISHLIST.find((w) => w.id === id)!.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)));
    expect(screen.queryByRole('heading', { level: 3, name: WISHLIST_TYPES.strategy })).not.toBeInTheDocument();
  });

  it('holds the vote order while votes are cast, picking it up again on a new sort', async () => {
    const ids = () =>
      Array.from(document.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
    mockVotes({ splendor: 3 }, [], [], { voted: 9 });
    renderWishlist('/?c=want&s=votes&v=grid');
    const vote = await screen.findByRole('button', { name: 'Vote for Zombie Burrito (0 votes)' });
    await waitFor(() => expect(vote).toBeEnabled());
    const before = ids();
    expect(before[0]).toBe('splendor');

    fireEvent.click(vote);
    // The count moves; the entry stays where the voter's pointer is.
    await screen.findByRole('button', { name: 'Voted for Zombie Burrito (9 votes)' });
    expect(ids()).toEqual(before);
  });

  it('marks an expansion with its base game, and says when we own it', async () => {
    mockVotes({});
    renderWishlist('/?c=want&v=grid');
    const seafarers = await screen.findByRole('heading', { name: 'Catan: Seafarers' });
    const card = seafarers.closest('[data-item-id]') as HTMLElement;
    expect(within(card).getByText('Expansion for Catan', { exact: false })).toHaveTextContent(
      'Expansion for Catan (owned)',
    );
    // Wyrmspan is itself on the wishlist, not in the collection.
    const academy = screen
      .getByRole('heading', { name: 'Wyrmspan: Dragon Academy' })
      .closest('[data-item-id]') as HTMLElement;
    expect(within(academy).getByText('Expansion for Wyrmspan', { exact: false })).toHaveTextContent(
      /^Expansion for Wyrmspan$/,
    );
    // A standalone game has no tag.
    const splendor = screen.getByRole('heading', { name: 'Splendor' }).closest('[data-item-id]') as HTMLElement;
    expect(within(splendor).queryByText(/Expansion for/)).not.toBeInTheDocument();
  });

  it('opens one row at a time in the list view, and closes it again', async () => {
    mockVotes({});
    renderWishlist('/?c=want&v=list');
    const [first, second] = WISHLIST;
    fireEvent.click(await screen.findByRole('button', { name: `Show details for ${first.name}` }));
    expect(screen.getByRole('button', { name: `Hide details for ${first.name}` })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: `Show details for ${second.name}` }));
    expect(screen.getByRole('button', { name: `Show details for ${first.name}` })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: `Hide details for ${second.name}` }));
    expect(screen.getByRole('button', { name: `Show details for ${second.name}` })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('marks an expansion in the list view too', async () => {
    mockVotes({});
    renderWishlist('/?c=want&v=list');
    await screen.findByText(WISHLIST[0].name);
    const row = document.querySelector('tr[data-item-id="dominion-seaside"]') as HTMLElement;
    expect(within(row).getAllByText('Expansion for Dominion', { exact: false })[0]).toHaveTextContent(
      'Expansion for Dominion (owned)',
    );
  });

  it('jumps from the header to the suggestion form, ready to type', async () => {
    mockVotes({});
    // jsdom has no scrollIntoView; stand one in for this test only.
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      renderWishlist('/?c=want');
      fireEvent.click(await screen.findByRole('button', { name: 'Suggest a game' }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('form', { name: 'Suggest a game' }));
      expect(screen.getByLabelText('Game')).toHaveFocus();
      // The form scroll lands it under the bar; focusing mustn't scroll again.
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('offers the Suggest button only once the form is there', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    renderWishlist('/?c=want');
    expect(screen.queryByRole('button', { name: 'Suggest a game' })).not.toBeInTheDocument();
  });

  it('says what a vote does, above the entries', async () => {
    mockVotes({});
    renderWishlist();
    const purpose = screen.getByText("Heart the games you'd play. The top pick is what we buy next.");
    const first = await screen.findByText(WISHLIST[0].name);
    expect(purpose.compareDocumentPosition(first)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  describe('with the filter driven from outside', () => {
    function Driver({ hidden }: { hidden?: boolean }) {
      const { dispatch } = useFilter();
      return (
        <>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'the' })}>search the</button>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'zombie' })}>search zombie</button>
          <button onClick={() => dispatch({ type: 'SET_SEARCH', payload: 'fec' })}>search fec</button>
          {hidden === undefined ? <Wishlist /> : <Wishlist hidden={hidden} />}
        </>
      );
    }
    const renderDriven = (url: string, hidden?: boolean) =>
      render(
        <MemoryRouter initialEntries={[url]}>
          <GamesProvider>
            <FilterProvider>
              <WishlistProvider>
                <Driver hidden={hidden} />
              </WishlistProvider>
            </FilterProvider>
          </GamesProvider>
        </MemoryRouter>,
      );

    it('is showing, and the anchor, when it is not told to hide', async () => {
      mockVotes({});
      const { container } = renderDriven('/?c=want');
      await screen.findByText(WISHLIST[0].name);
      const section = container.querySelector('section.wishlist')!;
      expect(section).not.toHaveAttribute('hidden');
      expect(section).toHaveAttribute('id', 'collection');
      expect(screen.getByRole('heading', { name: 'Wishlist' })).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Wishlist' })).toHaveAttribute('tabindex', '-1');
      expect(screen.getByRole('group', { name: 'Which games to show' })).toBeInTheDocument();
    });

    it('counts one game as "1 game"', async () => {
      mockVotes({});
      renderDriven('/?c=want');
      await screen.findByText(WISHLIST[0].name);
      fireEvent.click(screen.getByText('search zombie'));
      expect(await screen.findByText('1 game')).toBeInTheDocument();
      expect(screen.queryByText('1 games')).not.toBeInTheDocument();
    });

    it('takes up the votes cast when the filter changes, though not while they are cast', async () => {
      const zombie = WISHLIST.find((w) => w.name === 'Zombie Burrito')!;
      const ids = () =>
        Array.from(document.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
      mockVotes({ splendor: 3 }, [], [], { voted: 9 });
      renderDriven('/?c=want&s=votes&v=grid');
      const vote = await screen.findByRole('button', { name: 'Vote for Zombie Burrito (0 votes)' });
      await waitFor(() => expect(vote).toBeEnabled());
      expect(ids()[0]).toBe('splendor');
      fireEvent.click(vote);
      await screen.findByRole('button', { name: 'Voted for Zombie Burrito (9 votes)' });
      expect(ids()[0]).toBe('splendor');

      fireEvent.click(screen.getByText('search the'));
      await waitFor(() => expect(ids()[0]).toBe(zombie.id));
      expect(ids()).not.toContain('splendor');
    });

    it('takes up the votes cast when the filter changes to as many other games', async () => {
      const ids = () =>
        Array.from(document.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
      mockVotes({ nemesis: 5 }, [], [], { voted: 9 });
      renderDriven('/?c=want&s=votes&v=grid&q=inf');
      const vote = await screen.findByRole('button', { name: 'Vote for Zombie Burrito (0 votes)' });
      await waitFor(() => expect(vote).toBeEnabled());
      expect(ids()).toEqual(['nemesis', 'zombie-burrito']);
      fireEvent.click(vote);
      await screen.findByRole('button', { name: 'Voted for Zombie Burrito (9 votes)' });
      expect(ids()).toEqual(['nemesis', 'zombie-burrito']);

      fireEvent.click(screen.getByText('search fec'));
      await waitFor(() => expect(ids()).toEqual(['zombie-burrito', 'blood-on-the-clocktower']));
    });

    describe('keeping its heading under the sticky bar', () => {
      const stickyBar = (height: number) => {
        const bar = document.createElement('div');
        bar.setAttribute('data-sticky-header', '');
        Object.defineProperty(bar, 'offsetHeight', { value: height });
        document.body.append(bar);
        return bar;
      };

      it('scrolls back when a filter change leaves it above the bar', async () => {
        const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        const bar = stickyBar(60);
        try {
          mockVotes({});
          renderDriven('/?c=want');
          await screen.findByText(WISHLIST[0].name);
          expect(scrollTo).not.toHaveBeenCalled();
          fireEvent.click(screen.getByText('search zombie'));
          await screen.findByText('1 game');
          expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
        } finally {
          bar.remove();
        }
      });

      it('leaves the page alone while it is hidden', async () => {
        const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
        const bar = stickyBar(60);
        try {
          mockVotes({});
          renderDriven('/?c=want', true);
          await waitFor(() => expect(document.querySelector('[data-item-id]')).not.toBeNull());
          fireEvent.click(screen.getByText('search zombie'));
          await waitFor(() => expect(document.querySelectorAll('[data-item-id]')).toHaveLength(1));
          expect(scrollTo).not.toHaveBeenCalled();
        } finally {
          bar.remove();
        }
      });
    });
  });

  describe('Share wishlist', () => {
    let writeText: ReturnType<typeof vi.fn>;
    let originalClipboard: PropertyDescriptor | undefined;

    beforeEach(() => {
      writeText = vi.fn().mockResolvedValue(undefined);
      originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    });

    afterEach(() => {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        Reflect.deleteProperty(navigator as object, 'clipboard');
      }
    });

    it('copies the plain wishlist link, without the filters on screen, and says so', async () => {
      mockVotes({});
      renderWishlist('/?c=want&p=4&q=cat');
      const share = await screen.findByRole('button', { name: 'Share wishlist' });
      // Beside Suggest a game, before it.
      expect(share.nextElementSibling).toBe(screen.getByRole('button', { name: 'Suggest a game' }));
      fireEvent.click(share);
      await waitFor(() => expect(share).toHaveTextContent('Copied!'));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?c=want`);
      expect(screen.getByText('Link copied to clipboard')).toBeInTheDocument();
    });

    it('on a phone, turns its icon to a tick and "Copied"', async () => {
      stubMatchMedia(true);
      try {
        mockVotes({});
        renderWishlist('/?c=want');
        const share = await screen.findByRole('button', { name: 'Share wishlist' });
        fireEvent.click(share);
        await waitFor(() => expect(share).toHaveTextContent('Copied'));
        expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?c=want`);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('stays quiet when the clipboard refuses', async () => {
      writeText.mockRejectedValueOnce(new Error('denied'));
      mockVotes({});
      renderWishlist();
      const share = await screen.findByRole('button', { name: 'Share wishlist' });
      await act(async () => {
        fireEvent.click(share);
      });
      expect(writeText).toHaveBeenCalledOnce();
      expect(share).toHaveTextContent('Share wishlist');
      expect(screen.queryByText('Link copied to clipboard')).not.toBeInTheDocument();
    });

    it('goes back to "Share wishlist" after a moment, and forgets its timer on unmount', async () => {
      mockVotes({});
      const { unmount } = renderWishlist();
      const share = await screen.findByRole('button', { name: 'Share wishlist' });
      vi.useFakeTimers();
      try {
        const clear = vi.spyOn(globalThis, 'clearTimeout');
        await act(async () => {
          fireEvent.click(share);
        });
        expect(share).toHaveTextContent('Copied!');
        // A second copy restarts the moment rather than stacking a timer.
        clear.mockClear();
        await act(async () => {
          fireEvent.click(share);
        });
        expect(clear).toHaveBeenCalled();
        await act(() => vi.advanceTimersByTimeAsync(1799));
        expect(share).toHaveTextContent('Copied!');
        await act(() => vi.advanceTimersByTimeAsync(1));
        expect(share).toHaveTextContent('Share wishlist');
        await act(async () => {
          fireEvent.click(share);
        });
        clear.mockClear();
        unmount();
        expect(clear).toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
