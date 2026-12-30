import { buttonIn, press } from './helpers/buttons';
import { standIn } from './helpers/standIn';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import '../components/AdminPanel';
import Wishlist from '../components/Wishlist';
import { FilterProvider } from '../context/FilterContext';
import { WishlistProvider } from '../context/WishlistContext';
import { GamesProvider } from '../context/GamesContext';
import { AuthContext } from '../context/authContextValue';
import { useFilter } from '../context/useFilter';
import { FEW_WISHES, WISHLIST, answerWith, fewWishesAnswer, gamesAnswer, suggested } from './helpers/wishlist';
import { collapseFamilies } from '../utils/wishFamilies';

/** What the list shows of a wishlist: a family is one entry. */
const EVERY_ENTRY = collapseFamilies(WISHLIST, WISHLIST);
const ENTRIES = collapseFamilies(FEW_WISHES, FEW_WISHES).items;
import { WISHLIST_TYPES, WISHLIST_TYPE_ORDER } from '../data/keywords';
import { shares } from './helpers/shares';
import { textCounts } from './helpers/textCounts';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { operations, stubGraphql } from './helpers/graphqlFetch';

type Suggested = { id: string; game: string; name: string; note: string };

/**
 * Wishlist API: vote counts, this browser's votes, suggestions, owner
 * queue, vote results. `wishes` answers with only those entries and the suggestions.
 */
function mockVotes(
  counts: Record<string, number>,
  myVotes: string[] = [],
  suggestions: Suggested[] = [],
  { pending = [] as Suggested[], voted = 1, wishes = [] as string[] } = {},
) {
  return stubGraphql({
    Games: () => {
      const more = suggestions.map((s) => suggested({ id: s.id, name: s.game, suggestedBy: s.name, note: s.note }));
      if (wishes.length === 0) return fewWishesAnswer(more);
      const { games } = answerWith([], wishes);
      return { games: { ...games, wishlist: [...games.wishlist, ...more] } };
    },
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

function wishlistTree(url = '/?c=want', hidden = false, admin = false) {
  const auth = {
    admin,
    loaded: true,
    refresh: vi.fn(async () => {}),
  };
  return (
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
    </MemoryRouter>
  );
}

function renderWishlist(url = '/?c=want', hidden = false, admin = false) {
  return render(wishlistTree(url, hidden, admin));
}

describe('Wishlist', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('wishlist:anonId', 'anon-testtest');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows no count and no entries while the games query is still out', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    renderWishlist(`/?c=want&q=${encodeURIComponent(FEW_WISHES[0].name)}`);
    expect(screen.queryByText(/^\d+ games?$/)).not.toBeInTheDocument();
    expect(screen.queryByText(FEW_WISHES[0].name)).not.toBeInTheDocument();
  });

  it("says the wishlist didn't load when the games query fails with nothing saved, and tries again", async () => {
    let fail = true;
    stubGraphql({
      Games: () => {
        if (fail) throw new TypeError('Failed to fetch');
        return answerWith([], [FEW_WISHES[0].id]);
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
    expect(screen.queryByText(FEW_WISHES[0].name)).toBeNull();
    fail = false;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    await screen.findByText(FEW_WISHES[0].name);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each(shares(EVERY_ENTRY.items, 6))(
    'renders each wish in the default list layout (part %i)',
    async (_, entries) => {
      stubGraphql({
        Games: () => {
          const { games } = gamesAnswer();
          const ids = entries.flatMap((w) => (EVERY_ENTRY.pagesOf.get(w.id) ?? [w]).map((page) => page.id));
          return { games: { ...games, wishlist: games.wishlist.filter((w) => ids.includes(w.id)) } };
        },
        WishlistVotes: () => ({ wishlistVotes: { counts: [], myVotes: [] } }),
      });
      renderWishlist();
      await screen.findByText(entries[0].name);
      for (const item of entries) {
        // Scoped to the item's rows, so lookups don't grow with the list.
        const row = document.querySelector(`[data-item-id="${item.id}"]`) as HTMLElement;
        const texts = textCounts(row);
        expect(texts.get(item.name)).toBe(1);
        // The full description is in the row's pop-up, which a tap opens.
        const short = item.short ?? item.desc.split('. ')[0];
        expect([...texts.keys()].filter((text) => text.includes(short))).not.toEqual([]);
      }
    },
  );

  it('shows vote counts next to each item', async () => {
    const counts = Object.fromEntries(FEW_WISHES.map((w, i) => [w.id, i + 1]));
    mockVotes(counts);
    renderWishlist();
    // Match the full label, or a prefix hits expansions. Scoped to the
    // item's row, keeping name computation small.
    const expectCount = (item: (typeof ENTRIES)[number]) => {
      const n = counts[item.id];
      const row = document.querySelector<HTMLElement>(`[data-item-id="${item.id}"]`);
      const name = `Vote for ${item.name} (${n} ${n === 1 ? 'vote' : 'votes'})`;
      expect(row && buttonIn(row, name)).toHaveTextContent(String(n));
    };
    // The counts come in one answer: once one shows, the rest do.
    await waitFor(() => expectCount(ENTRIES[0]));
    ENTRIES.forEach(expectCount);
  });

  const expectedGroups = WISHLIST_TYPE_ORDER.filter((t) => FEW_WISHES.some((w) => w.type === t)).map(
    (t) => WISHLIST_TYPES[t],
  );

  it('groups the grid by type under the group sort, in the configured type order', async () => {
    mockVotes({});
    renderWishlist('/?c=want&s=group&v=grid');
    await screen.findByText(FEW_WISHES[0].name);

    // Group headings only: the suggestion form has its own h3.
    const headings = Array.from(document.querySelectorAll('.group-hd')).map((h) => h.textContent);
    expect(headings).toEqual(expectedGroups);

    // Every card rendered under a group heading has that group's type.
    for (const group of document.querySelectorAll('.wish-group')) {
      const label = group.querySelector('h3')!.textContent;
      const ids = Array.from(group.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        expect(WISHLIST_TYPES[FEW_WISHES.find((w) => w.id === id)!.type]).toBe(label);
      }
    }
  });

  it("groups the table by type with the collection's group rows, and each row belongs to its group", async () => {
    mockVotes({});
    renderWishlist('/?c=want&s=group');
    await screen.findByText(FEW_WISHES[0].name);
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
      expect(WISHLIST_TYPES[FEW_WISHES.find((w) => w.id === id)!.type]).toBe(current);
    }
  });

  it('sorts items within a group by vote count under the group sort, highest first', async () => {
    // Votes in an order that is neither A to Z nor its reverse.
    const strategy = ENTRIES.filter((w) => w.type === 'strategy').sort((a, b) => a.name.localeCompare(b.name));
    expect(strategy.length).toBeGreaterThan(3);
    const [none, second, first, third] = strategy.map((w) => w.name);
    const votes: Record<string, number> = { [first]: 3, [second]: 2, [third]: 1 };
    mockVotes(Object.fromEntries(strategy.map((w) => [w.id, votes[w.name] ?? 0])));
    renderWishlist('/?c=want&s=group&v=grid');

    const shown = () => {
      const heading = screen.getByRole('heading', { level: 3, name: WISHLIST_TYPES.strategy });
      return within(heading.parentElement!)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent);
    };
    const rest = strategy.slice(4).map((w) => w.name);
    await waitFor(() => expect(shown()).toEqual([first, second, third, none, ...rest]));
  });

  it('orders each group by a column sort clicked on top of the group sort', async () => {
    mockVotes({});
    renderWishlist('/?c=want&s=group');
    await screen.findByText(FEW_WISHES[0].name);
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

  it('lists items flat in A to Z order under the default sort', async () => {
    mockVotes({});
    renderWishlist();
    await screen.findByText(FEW_WISHES[0].name);
    expect(document.querySelectorAll('.list-group-row')).toHaveLength(0);
    const rowNames = Array.from(document.querySelectorAll('tr.game-row .col-name-wrap .col-name')).map(
      (n) => n.textContent ?? '',
    );
    expect(rowNames).toEqual([...rowNames].sort((a, b) => a.localeCompare(b)));
  });

  it('lays cards out flat in A to Z order under the default sort', async () => {
    mockVotes({});
    renderWishlist('/?c=want&v=grid');
    await screen.findByText(FEW_WISHES[0].name);
    expect(document.querySelectorAll('.group-hd')).toHaveLength(0);
    // Flat grid: card headings sit directly under the section h2, so they are h3.
    const names = [...document.querySelectorAll('h3')]
      .map((h) => h.textContent ?? '')
      .filter((n) => n !== 'Suggest a game');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('applies the search', async () => {
    mockVotes({});
    renderWishlist('/?c=want&q=wingspan');
    await screen.findByText('Wingspan');
    expect(screen.queryByText('Splendor')).not.toBeInTheDocument();
    expect(screen.getByText(/\b1 game\b/)).toBeInTheDocument();
  });

  it('applies the number of players', async () => {
    mockVotes({});
    renderWishlist('/?c=want&p=12');
    await screen.findByText('Wavelength');
    expect(screen.queryByText('Lost Cities')).not.toBeInTheDocument();
  });

  it('says when nothing fits the filters, with a button that clears them', async () => {
    mockVotes({}, [], [], { wishes: [FEW_WISHES[0].id] });
    renderWishlist('/?c=want&q=zzzz-no-such-game');
    expect(await screen.findByText('No wishlist games match your filters.')).toBeInTheDocument();
    press(document, 'Clear filters');
    expect(await screen.findByText(FEW_WISHES[0].name)).toBeInTheDocument();
  });

  it('switches to list layout when the filter view is set to list', async () => {
    mockVotes({}, [], [], { wishes: [FEW_WISHES[0].id] });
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

    await screen.findByText(FEW_WISHES[0].name);
    // Default view is 'list' per initialFilterState: the collection's table.
    expect(container.querySelector('.table-wrap table.games-list')).toBeInTheDocument();
    expect(container.querySelector('thead')).toHaveTextContent('Name');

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
      await screen.findByText(FEW_WISHES[0].name);
      expect(document.querySelector('table.games-list')).toBeNull();
      expect(document.querySelector('.lines [data-testid="wishlist-item"]')).not.toBeNull();
      press(document, 'Show as cards');
      expect(document.querySelector('.wish-grid .wish-card')).not.toBeNull();
      expect(document.querySelector('.lines')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('on a phone, ends the heading with the rows-or-cards switch, and leaves Suggest to the bar', async () => {
    stubMatchMedia(true);
    try {
      mockVotes({});
      renderWishlist('/?c=want');
      const flip = await screen.findByRole('button', { name: 'Show as cards' });
      expect(flip.closest('.sec-hd')).not.toBeNull();
      expect(screen.queryByRole('button', { name: 'Share wishlist' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Suggest a game' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Collection' })).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("votes from a phone's line without opening it, and opens it to show the rest", async () => {
    stubMatchMedia(true);
    try {
      const fetchSpy = mockVotes({}, [], [], { wishes: [FEW_WISHES[0].id, FEW_WISHES[1].id] });
      renderWishlist('/?c=want');
      const item = FEW_WISHES[0];
      await screen.findByText(item.name);
      const vote = await screen.findByRole('button', { name: `Vote for ${item.name} (0 votes)` });
      await waitFor(() => expect(vote).toBeEnabled());
      fireEvent.click(vote);
      await waitFor(() => expect(operations(fetchSpy).some((op) => op.operationName === 'Vote')).toBe(true));
      const toggle = screen.getByRole('button', { name: `More about ${item.name}` });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(toggle);
      expect(screen.getByRole('button', { name: `More about ${item.name}` })).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(screen.getByRole('button', { name: `More about ${item.name}` }));
      expect(screen.getByRole('button', { name: `More about ${item.name}` })).toHaveAttribute('aria-expanded', 'false');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('POSTs a vote when the vote button is clicked', async () => {
    const fetchSpy = mockVotes({ [FEW_WISHES[0].id]: 0 });
    const votes = () => operations(fetchSpy).filter((o) => o.operationName === 'Vote');

    renderWishlist();
    await screen.findByText(FEW_WISHES[0].name);

    const item = screen
      .getAllByTestId('wishlist-item')
      .find((el) => el.getAttribute('data-item-id') === FEW_WISHES[0].id)!;
    const voteBtn = within(item).getByRole('button', { name: /Vote for/ });
    await waitFor(() => expect(voteBtn).toBeEnabled());

    fireEvent.click(voteBtn);

    await waitFor(() => expect(votes()).toHaveLength(1));
    expect(votes()[0].variables).toMatchObject({ itemId: FEW_WISHES[0].id, vote: 1 });
  });

  describe('a vote that failed in a pop-up', () => {
    const alerts = () => document.querySelectorAll('[role="alert"]');
    const popup = () => screen.getByLabelText(/^About /);

    /** The list with a wish's pop-up open and its vote failed; `up` lets the next vote through. */
    async function failVote() {
      const api = { up: false };
      stubGraphql({
        Games: () => answerWith([], ['lost-cities']),
        PendingSuggestions: () => ({ pendingSuggestions: [] }),
        WishlistVotes: ({ ids }) => ({
          wishlistVotes: { counts: (ids as string[]).map((id) => ({ id, count: 0 })), myVotes: [] },
        }),
        Vote: () => {
          if (!api.up) throw new Error('offline');
          return { vote: { count: 1 } };
        },
      });
      renderWishlist();
      // Found by label and attribute: a role query over the whole page takes most of the time.
      const [more] = await screen.findAllByLabelText(/^More about /);
      fireEvent.click(more);
      const vote = () => buttonIn(popup(), /^Vote(d)? (·.* )?for /);
      await waitFor(() => expect(vote()).toBeEnabled());
      fireEvent.click(vote());
      const notice = await within(popup()).findByRole('alert');
      return { api, more: more, notice };
    }

    it('says so inside it, where the keyboard can reach Try again', async () => {
      const { api, notice } = await failVote();
      expect(notice).toHaveTextContent("That vote didn't save, so it was undone.");
      expect(alerts()).toHaveLength(1);
      api.up = true;
      press(notice, 'Try again');
      await waitFor(() => expect(alerts()).toHaveLength(0));
    });

    it('says so in the list once it closes, and in it again once it opens', async () => {
      const { api, more } = await failVote();
      const dialog = popup();
      press(dialog, 'Close');
      // jsdom runs no transition: end it, or the close waits out its hang guard.
      fireEvent.transitionEnd(dialog);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(screen.getByLabelText('Dismiss')).toBeInTheDocument();
      fireEvent.click(more);
      expect(alerts()).toHaveLength(1);
      api.up = true;
      press(within(popup()).getByRole('alert'), 'Try again');
      await waitFor(() => expect(alerts()).toHaveLength(0));
    });
  });

  it('renders approved friend suggestions in their own group in their own group', async () => {
    const fetchSpy = mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: 'Mean fun' }]);
    renderWishlist('/?c=want&s=group&v=grid');
    await waitFor(() => expect(screen.getByText('Root')).toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 3, name: 'Suggested by friends' })).toBeInTheDocument();
    expect(screen.getByText('“Mean fun”')).toBeInTheDocument();
    expect(screen.getByText(`${ENTRIES.length + 1} games`)).toBeInTheDocument();
    // A passive effect requests the suggestion's votes after mount, so
    // wait, don't read instantly.
    const voteCall = () => operations(fetchSpy).find((o) => o.operationName === 'WishlistVotes');
    await waitFor(() => expect(voteCall()).toBeDefined());
    expect(voteCall()?.variables.ids).toContain('sug-abc123');
  });

  it('hides itself and drops the anchor id when the collection is showing', async () => {
    mockVotes({});
    const { container } = renderWishlist('/', true);
    const section = container.querySelector('section.wishlist')!;
    expect(section).toHaveAttribute('hidden');
    expect(section).not.toHaveAttribute('id');
    expect(await screen.findByText(FEW_WISHES[0].name)).not.toBeVisible();
  });

  it('shows the suggestion form but no owner tools when signed out', async () => {
    mockVotes({});
    renderWishlist();
    expect(await screen.findByRole('form', { name: 'Suggest a game' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Owner tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
  });

  // The panel's module is imported by the file, so no wait here includes loading it. One entry and
  // label queries keep the page quick to search on a busy machine.
  it("shows the owner's pencils only with the panel above them, so nothing jumps", async () => {
    mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: '' }]);
    renderWishlist('/?c=want&q=root', false, true);
    expect(await screen.findByLabelText('Edit Root')).toBeInTheDocument();
    expect(screen.getByLabelText('Owner tools')).toBeInTheDocument();
  });

  it('brings the owner tools when sign-in is confirmed after the list shows', async () => {
    mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: '' }]);
    const view = renderWishlist('/?c=want&q=root');
    await screen.findByRole('form', { name: 'Suggest a game' });
    view.rerender(wishlistTree('/?c=want&q=root', false, true));
    expect(await screen.findByLabelText('Owner tools')).toBeInTheDocument();
  });

  it("shows the owner tools and every entry's controls when signed in", async () => {
    mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: '' }], {
      pending: [{ id: 'sug-p', game: 'Ark Nova', name: 'Sam', note: '' }],
      wishes: ['splendor'],
    });
    renderWishlist('/?c=want', false, true);
    expect(await screen.findByLabelText('Owner tools')).toBeInTheDocument();
    expect(await screen.findByLabelText('Approve Ark Nova')).toBeInTheDocument();
    // Each entry's pencil is on its box art; Remove is in the edit sheet.
    expect(await screen.findByLabelText('Edit Root')).toBeInTheDocument();
    expect(screen.getByLabelText('Edit Splendor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Root' })).not.toBeInTheDocument();
  });

  it('keeps the owner tools put away behind a wrench that counts what waits', async () => {
    mockVotes({}, [], [{ id: 'sug-abc123', game: 'Root', name: 'Alex', note: '' }], {
      pending: [{ id: 'sug-p', game: 'Ark Nova', name: 'Sam', note: '' }],
    });
    renderWishlist('/?c=want&q=root', false, true);
    const wrench = await screen.findByRole('button', { name: 'Open owner tools, 1 waiting' });
    expect(wrench).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Owner tools')).not.toBeVisible();
    fireEvent.click(wrench);
    expect(screen.getByLabelText('Owner tools')).toBeVisible();
    fireEvent.keyDown(wrench, { key: 'Escape' });
    expect(screen.getByLabelText('Owner tools')).not.toBeVisible();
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
    // Poll Wingspan's card only: a role query over them all is slow.
    await waitFor(() => {
      const card = document.querySelector<HTMLElement>('[data-item-id="wingspan"]');
      expect(card && within(card).getByRole('button', { name: 'Vote for Wingspan (5 votes)' })).toBeInTheDocument();
    });
    const ids = Array.from(document.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
    expect(ids.slice(0, 3)).toEqual(['wingspan', 'lost-cities', 'splendor']);
    // The rest, unvoted, follow A→Z.
    const rest = ids.slice(3).map((id) => FEW_WISHES.find((w) => w.id === id)!.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)));
    expect(screen.queryByRole('heading', { level: 3, name: WISHLIST_TYPES.strategy })).not.toBeInTheDocument();
  });

  it('holds the vote order while votes are cast, picking it up again on a new sort', async () => {
    const ids = () =>
      Array.from(document.querySelectorAll('[data-item-id]')).map((el) => el.getAttribute('data-item-id'));
    mockVotes({ splendor: 3 }, [], [], { voted: 9, wishes: ['lost-cities', 'splendor', 'zombie-burrito'] });
    renderWishlist('/?c=want&s=votes&v=grid');
    const vote = await screen.findByRole('button', { name: 'Vote for Zombie Burrito (0 votes)' });
    await waitFor(() => expect(vote).toBeEnabled());
    const before = ids();
    expect(before).toEqual(['splendor', 'lost-cities', 'zombie-burrito']);

    fireEvent.click(vote);
    // The count moves; the entry stays where the voter's pointer is.
    await screen.findByRole('button', { name: 'Voted for Zombie Burrito (9 votes)' });
    expect(ids()).toEqual(before);
  });

  it('marks an expansion with its base game in its pop-up, and says when we own it', async () => {
    mockVotes({});
    stubMatchMedia(true);
    renderWishlist('/?c=want&v=grid');
    const open = async (name: string) => {
      const card = (await screen.findByText(name, { selector: 'h1, h2, h3, h4' })).closest(
        '[data-item-id]',
      ) as HTMLElement;
      press(card, `More about ${name}`);
      const dialog = await screen.findByLabelText(`About ${name}`, { selector: '[role="dialog"]' });
      return dialog;
    };
    const seafarers = await open('Catan: Seafarers');
    expect(within(seafarers).getByText('Expansion')).toBeInTheDocument();
    expect(within(seafarers).getByText(/Needs Catan, which you already own\./)).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    // Wingspan is wishlisted; Dragon Academy is one of its versions, a card page.
    const wingspan = await open('Wingspan');
    const dots = within(within(wingspan).getByLabelText('Versions', { selector: '[role="group"]' }));
    fireEvent.click(dots.getByRole('button', { name: 'Wyrmspan' }));
    fireEvent.click(dots.getByRole('button', { name: 'Wyrmspan: Dragon Academy' }));
    expect(within(wingspan).getByRole('heading', { level: 2 })).toHaveTextContent('Wyrmspan: Dragon Academy');
    expect(within(wingspan).getByText('version')).toBeInTheDocument();
    expect(within(wingspan).queryByText('Version of Wingspan', { exact: false })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('opens one row at a time in the list view, and closes it again', async () => {
    const [first, second] = FEW_WISHES;
    mockVotes({}, [], [], { wishes: [first.id, second.id] });
    renderWishlist('/?c=want&v=list');
    await screen.findByText(first.name);
    press(document, `More about ${first.name}`);
    expect(buttonIn(document, `More about ${first.name}`)).toHaveAttribute('aria-expanded', 'true');
    press(document, `More about ${second.name}`);
    expect(buttonIn(document, `More about ${first.name}`)).toHaveAttribute('aria-expanded', 'false');
    press(document, `More about ${second.name}`);
    expect(buttonIn(document, `More about ${second.name}`)).toHaveAttribute('aria-expanded', 'false');
  });

  it('says what an expansion needs in the list view, without an Expansion tag', async () => {
    mockVotes({});
    renderWishlist('/?c=want&v=list');
    await screen.findByText(FEW_WISHES[0].name);
    const row = document.querySelector('tr[data-item-id="dominion-seaside"]') as HTMLElement;
    expect(within(row).queryByText('Expansion')).not.toBeInTheDocument();
    expect(within(row).getAllByText(/Needs Dominion, which you already own\./)[0]).toBeInTheDocument();
  });

  it('jumps from the header to the suggestion form, ready to type', async () => {
    mockVotes({});
    // jsdom has no scrollIntoView; stand one in for this test only.
    const scrollIntoView = vi.fn();
    const restore = standIn(Element.prototype, 'scrollIntoView', scrollIntoView);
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
      restore();
    }
  });

  it('offers the Suggest button only once the form is there', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    renderWishlist('/?c=want');
    expect(screen.queryByRole('button', { name: 'Suggest a game' })).not.toBeInTheDocument();
  });
});
