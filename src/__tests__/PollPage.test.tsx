import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import PollPage from '../components/PollPage';
import type { PollData } from '../client/pollApi';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { LOADING, SHELF } from './helpers/collection';
import { WEIGHED_GAMES } from './helpers/wishlist';
import { difficultyOf } from '../utils/difficulty';
import { setDisplayName } from '../client/displayName';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { AuthContext } from '../context/authContextValue';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';
import { loaded } from './helpers/loaded';
// Loaded with the file, as the pencil's tests are not about its load.
import '../components/EditGameSheet';
import { buttonIn, press } from './helpers/buttons';
import { waitForHook } from './helpers/waitForHook';

// The poll page (#291): games, ticks, the first tick's name and errors.

const ID = '0123456789abcdef';
const [first, second, third, fourth] = SHELF;

const poll = (over: Partial<PollData> = {}): PollData => ({
  id: ID,
  title: 'Friday night',
  games: [first.slug, second.slug, third.slug],
  addedGames: [],
  closesAt: new Date(2030, 0, 8).getTime(),
  ballots: [
    { name: 'Sam', picks: [second.slug, third.slug] },
    { name: 'Dana', picks: [second.slug] },
  ],
  mine: null,
  ...over,
});

function renderPage(over: Partial<React.ComponentProps<typeof CollectionFixture>> = {}) {
  return render(
    <CollectionFixture {...over}>
      <MemoryRouter initialEntries={[`/poll/${ID}`]}>
        <FilterProvider>
          <Routes>
            <Route path="/poll/:id" element={<PollPage />} />
          </Routes>
        </FilterProvider>
      </MemoryRouter>
    </CollectionFixture>,
  );
}

const card = (name: string) => buttonIn(document, `More about ${name}`).closest('li')!;
const gameNames = () => [...document.querySelectorAll('h2')].map((h) => h.textContent);
const addGame = () => screen.findByRole('button', { name: 'Add a game' });
const tickOf = (name: string) => buttonIn(document, (label) => label.startsWith(`Vote for ${name}`));

beforeEach(() => {
  localStorage.clear();
  stubMatchMedia(true);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const answers = (over: Handlers = {}) => stubGraphql({ Poll: () => ({ poll: poll() }), ...over });

describe('the poll page', () => {
  it('shows its title, the games most voted first, and the leader', async () => {
    answers();
    renderPage();
    expect(await screen.findByText('Friday night', { selector: 'h1' })).toBeInTheDocument();
    expect(gameNames()).toEqual([second.name, third.name, first.name]);
    expect(document.querySelector('[role="status"]')).toHaveTextContent(`${second.name} leads with 2 votes`);
    expect(screen.getByText('2 voted')).toBeInTheDocument();
    expect(screen.getByText(/^Closes Jan 8/)).toBeInTheDocument();
  });

  it("opens the collection's pop-up on a tap, with the game's tools and rules", async () => {
    answers();
    renderPage({ collection: WEIGHED_GAMES });
    await screen.findByText('Friday night', { selector: 'h1' });
    const more = buttonIn(card(first.name), `More about ${first.name}`);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const popup = await screen.findByRole('dialog');
    expect(within(popup).getByRole('link', { name: `Play ${first.name}` })).toBeInTheDocument();
  });

  it("shows each game's difficulty in its meta line", async () => {
    answers();
    renderPage({ collection: WEIGHED_GAMES });
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    const label = difficultyOf(WEIGHED_GAMES.find((g) => g.slug === first.slug)!)!.split(' · ')[0];
    expect(within(card(first.name)).getByText(`Difficulty: ${label}`)).toBeInTheDocument();
  });

  it('names each vote button for its count, and draws the count only once there is one', async () => {
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    expect(tickOf(second.name)).toHaveAttribute('aria-label', `Vote for ${second.name} (2 votes)`);
    expect(tickOf(second.name)).toHaveAttribute('data-count', '2');
    expect(tickOf(third.name)).toHaveAttribute('aria-label', `Vote for ${third.name} (1 vote)`);
    expect(tickOf(first.name)).toHaveAttribute('aria-label', `Vote for ${first.name} (0 votes)`);
    expect(tickOf(first.name)).not.toHaveAttribute('data-count');
  });

  it('names who voted in a bubble over the tick, on a press and hold, and only where there are voters', async () => {
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.contextMenu(tickOf(second.name));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Sam, Dana');
    fireEvent.contextMenu(tickOf(first.name));
    expect(within(tickOf(first.name).parentElement!).queryByRole('tooltip')).toBeNull();
  });

  it('draws the same games as the collection’s cards from the tablet up, with the same tick and bubble', async () => {
    stubMatchMedia(false);
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    expect(gameNames()).toEqual([second.name, third.name, first.name]);
    expect(document.querySelector('.games-grid')).not.toBeNull();
    expect(tickOf(second.name)).toHaveAttribute('data-count', '2');
    fireEvent.contextMenu(tickOf(second.name));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Sam, Dana');
  });

  it('holds Add a game back until the games are in', async () => {
    answers();
    const { unmount } = renderPage();
    // Before the poll has come, there is nothing to add to.
    expect(screen.queryByRole('button', { name: 'Add a game' })).toBeNull();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    expect(await addGame()).toBeInTheDocument();
    unmount();
    const loading = renderPage(LOADING);
    await screen.findByLabelText('Loading the poll');
    expect(screen.queryByRole('button', { name: 'Add a game' })).toBeNull();
    loading.unmount();
    renderPage({ ...LOADING, collectionStatus: 'failed' });
    await screen.findByText(/The games didn't load/);
    expect(screen.queryByRole('button', { name: 'Add a game' })).toBeNull();
  });

  it('puts Add Game on the title line, and the voted count, closing date and voter on a line of their own', async () => {
    answers({ Poll: () => ({ poll: poll({ mine: { name: 'Jordan', picks: [first.slug] } }) }) });
    renderPage();
    const button = await addGame();
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.parentElement).toContainElement(button);
    const status = screen.getByText(/\d voted/).parentElement!;
    expect(title.parentElement).not.toContainElement(status);
    expect(status).toHaveTextContent(/voted\s*·\s*Closes Jan 8\s*·\s*Voting as Jordan/);
  });

  it('says so when nobody has voted yet', async () => {
    answers({ Poll: () => ({ poll: poll({ ballots: [] }) }) });
    renderPage();
    expect(await screen.findByText(/No votes yet/)).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('asks a first name at the first tick, sends the ballot under it, and remembers it', async () => {
    const spy = answers({
      SetBallot: ({ pollId, name, picks }) => ({
        setBallot: poll({
          id: pollId as string,
          ballots: poll().ballots,
          mine: { name: name as string, picks: picks as string[] },
        }),
      }),
    });
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    const sheet = await screen.findByRole('dialog', { name: "Who's voting?" });
    expect(within(sheet).queryByText(/Your first tick/)).toBeNull();
    fireEvent.change(within(sheet).getByLabelText(/first name/), { target: { value: ' Jordan ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Vote' }));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    const [, ballot] = operations(spy);
    expect(ballot.operationName).toBe('SetBallot');
    expect(ballot.variables).toMatchObject({ pollId: ID, name: 'Jordan', picks: [first.slug] });
    expect(String(ballot.variables.voterId)).toMatch(/^[a-zA-Z0-9-]{8,64}$/);
    expect(localStorage.getItem('gameroom:name')).toBe('Jordan');
    expect(await screen.findByRole('button', { name: 'Voting as Jordan. Change name' })).toHaveAttribute(
      'data-lint-input',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('drops the tick on Not now, and refuses a name that is not a first name', async () => {
    const spy = answers();
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    const sheet = await screen.findByRole('dialog', { name: "Who's voting?" });
    fireEvent.change(within(sheet).getByLabelText(/first name/), { target: { value: '<b>' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Vote' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/Use a first name/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(operations(spy).map((o) => o.operationName)).toEqual(['Poll']);
    expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles a later tick with no question, one write at a time, and keeps every game where it was', async () => {
    let mine = { name: 'Jordan', picks: [first.slug] };
    const spy = answers({
      Poll: () => ({ poll: poll({ mine }) }),
      SetBallot: ({ name, picks }) => {
        mine = { name: name as string, picks: picks as string[] };
        return { setBallot: poll({ mine }) };
      },
    });
    renderPage();
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    const before = gameNames();
    fireEvent.click(tickOf(third.name));
    expect(tickOf(third.name)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tickOf(first.name));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'false'));
    await waitForHook(() => expect(operations(spy).filter((o) => o.operationName === 'SetBallot')).toHaveLength(2));
    const writes = operations(spy).filter((o) => o.operationName === 'SetBallot');
    expect(writes[0].variables.picks).toEqual([first.slug, third.slug]);
    expect(writes[1].variables.picks).toEqual([third.slug]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gameNames()).toEqual(before);
  });

  it('keeps the voter’s name when the last tick is taken back, so the next tick asks nothing and the voter still shows', async () => {
    let mine: { name: string; picks: string[] } | null = { name: 'Jordan', picks: [first.slug] };
    answers({
      Poll: () => ({ poll: poll({ mine }) }),
      SetBallot: ({ name, picks }) => {
        mine = (picks as string[]).length === 0 ? null : { name: name as string, picks: picks as string[] };
        return { setBallot: poll({ mine }) };
      },
    });
    renderPage();
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.click(tickOf(first.name));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'false'));
    await waitFor(() => expect(mine).toBeNull());
    expect(screen.getByRole('button', { name: 'Voting as Jordan. Change name' })).toBeInTheDocument();
    expect(screen.getByText('2 voted')).toBeInTheDocument();
    fireEvent.click(tickOf(second.name));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(tickOf(second.name)).toHaveAttribute('aria-pressed', 'true'));
  });

  it('drops a read that was out of date when a write finished, and a notice a later tick made stale', async () => {
    let release: () => void = () => {};
    let late = false;
    const spy = answers({
      Poll: async () => {
        if (late) await new Promise<void>((resolve) => (release = resolve));
        return { poll: poll({ mine: null }) };
      },
      SetBallot: ({ name, picks }) => ({
        setBallot: poll({ mine: { name: name as string, picks: picks as string[] } }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(tickOf(first.name));
    fireEvent.change(await screen.findByLabelText(/first name/), { target: { value: 'Jordan' } });
    press(document, 'Vote');
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    // A refetch begun now answers after the next write: it is the older, and is dropped.
    late = true;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    fireEvent.click(tickOf(second.name));
    await waitForHook(() => expect(operations(spy).filter((o) => o.operationName === 'SetBallot')).toHaveLength(2));
    await waitFor(() => expect(tickOf(second.name)).toHaveAttribute('aria-pressed', 'true'));
    release();
    await waitForHook(() => expect(operations(spy).filter((o) => o.operationName === 'Poll')).toHaveLength(2));
    expect(tickOf(second.name)).toHaveAttribute('aria-pressed', 'true');
    expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true');
  });

  it('puts a tick back, and says so with Try again, when it does not go through', async () => {
    let fail = true;
    const spy = answers({
      Poll: () => ({ poll: poll({ mine: { name: 'Jordan', picks: [] } }) }),
      SetBallot: ({ name, picks }) =>
        fail
          ? gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500)
          : { setBallot: poll({ mine: { name: name as string, picks: picks as string[] } }) },
    });
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    expect(await screen.findByRole('alert')).toHaveTextContent("That tick didn't save, so it was undone.");
    expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'false');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    expect(operations(spy).filter((o) => o.operationName === 'SetBallot')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('changes the name on the ballot and keeps its ticks', async () => {
    const spy = answers({
      Poll: () => ({ poll: poll({ mine: { name: 'Jordan', picks: [first.slug] } }) }),
      SetBallot: ({ name, picks }) => ({
        setBallot: poll({ mine: { name: name as string, picks: picks as string[] } }),
      }),
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Voting as Jordan. Change name' }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText(/first name/), { target: { value: 'Jo' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Voting as Jo. Change name' })).toBeInTheDocument());
    expect(operations(spy).at(-1)?.variables).toMatchObject({ name: 'Jo', picks: [first.slug] });
  });

  it('says a closed poll, or a wrong link, is so, with the way home to the page around it', async () => {
    answers({ Poll: () => gqlError('This poll has closed, or the link is wrong', 'NOT_FOUND', 404) });
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This poll has closed, or the link is wrong' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Poll closed · The Game Room');
  });

  it('says so when it cannot ask, with Try again that asks again', async () => {
    let up = false;
    answers({
      Poll: () => {
        if (!up) throw new Error('offline');
        return { poll: poll() };
      },
    });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Something went wrong/);
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Friday night' })).toBeInTheDocument();
  });

  it('waits for the games, and says when they did not load', async () => {
    answers();
    const { unmount } = renderPage(LOADING);
    expect(await screen.findByLabelText('Loading the poll')).toBeInTheDocument();
    unmount();
    renderPage({ ...LOADING, collectionStatus: 'failed' });
    expect(await screen.findByText(/The games didn't load/)).toBeInTheDocument();
  });

  it('holds back its list, and its no-votes note, until the games are in', async () => {
    answers({ Poll: () => ({ poll: poll({ ballots: [] }) }) });
    renderPage(LOADING);
    expect(await screen.findByRole('heading', { level: 1, name: 'Friday night' })).toBeInTheDocument();
    expect(screen.getByLabelText('Loading the poll')).toBeInTheDocument();
    expect(screen.queryByText(/No votes yet/)).not.toBeInTheDocument();
  });

  it('drops a game the collection no longer has, and shows one a friend added with who added it', async () => {
    answers({
      Poll: () => ({
        poll: poll({
          games: ['removed-game', first.slug],
          addedGames: [
            {
              key: 'bgg:266192',
              name: 'Wingspan',
              players: '1–5',
              dur: '1 hr 10 min',
              img: null,
              addedBy: 'Dana',
              awards: [{ name: 'KdJ', year: 2019, result: 'Winner' }],
            },
          ],
          ballots: [{ name: 'Dana', picks: ['bgg:266192'] }],
        }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    expect(gameNames()).toEqual(['Wingspan', first.name]);
    expect(screen.getByText('Added by Dana')).toBeInTheDocument();
  });

  it('draws a friend-added game as the same card as the others from the tablet up', async () => {
    stubMatchMedia(false);
    answers({
      Poll: () => ({
        poll: poll({
          games: [first.slug],
          addedGames: [
            {
              key: 'bgg:266192',
              name: 'Wingspan',
              players: '1–5',
              dur: '1 hr',
              img: null,
              addedBy: 'Dana',
              awards: [],
            },
            { key: 'bgg:13', name: 'Catan', players: '3–4', dur: '1 hr', img: null, addedBy: 'Sam', awards: [] },
          ],
          ballots: [{ name: 'Dana', picks: ['bgg:266192'] }],
        }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    const card = screen.getByText('Added by Dana').closest('.game-card');
    expect(card).toHaveClass('row-span-4', 'mt-4');
    expect(card).toContainElement(screen.getByRole('heading', { level: 2, name: 'Wingspan' }));
    // Only the vote tick: no pills, pager, pencil or "More"; tapping opens nothing.
    const buttons = within(card as HTMLElement).getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName(/^Vote for Wingspan/);
    // A game with a vote and one with none, and neither ticked by the one voting here.
    expect(tickOf('Wingspan')).toHaveAttribute('aria-label', 'Vote for Wingspan (1 vote)');
    expect(tickOf('Wingspan')).toHaveAttribute('aria-pressed', 'false');
    expect(tickOf('Catan')).toHaveAttribute('aria-label', 'Vote for Catan (0 votes)');
    expect(tickOf('Catan')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.contextMenu(tickOf('Wingspan'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Dana');
    fireEvent.click(card as HTMLElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((card as HTMLElement).className).not.toContain('cursor-pointer');
  });

  it('asks not to be indexed or to send a referrer', async () => {
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
    expect(document.title).toBe('Friday night · The Game Room');
  });
});

describe('adding a game', () => {
  const found = {
    id: 266192,
    name: 'Wingspan: A Very Long Name Indeed For A Bird Game',
    year: 2019,
    players: '1–5',
    dur: '1 hr 10 min',
    desc: 'Birds.',
    img: null,
  };

  it('searches on Search, shows each result in full, adds one under the first name, and shows it', async () => {
    const spy = answers({
      SearchPollGames: () => ({ searchPollGames: [found] }),
      AddPollGame: ({ name, bggId }) => ({
        addPollGame: poll({
          addedGames: [
            {
              key: `bgg:${String(bggId)}`,
              name: 'Wingspan',
              players: '1–5',
              dur: '',
              img: null,
              addedBy: name as string,
              awards: [],
            },
          ],
        }),
      }),
    });
    renderPage();
    fireEvent.click(await addGame());
    const sheet = await screen.findByRole('dialog', { name: 'Add a game' });
    fireEvent.change(within(sheet).getByLabelText('Your first name'), { target: { value: 'Dana' } });
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wingspan' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    const result = await within(sheet).findByText(found.name, { exact: false });
    expect(result).toHaveTextContent(`${found.name} (2019)`);
    expect(within(sheet).getByText('1–5 players · 1 hr 10 min')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: `Add ${found.name}` }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Added by Dana')).toBeInTheDocument();
    expect(operations(spy).find((o) => o.operationName === 'AddPollGame')?.variables).toMatchObject({
      pollId: ID,
      name: 'Dana',
      bggId: 266192,
    });
    expect(localStorage.getItem('gameroom:name')).toBe('Dana');
  });

  it('shows a result’s description under it, and nothing where it has none', async () => {
    answers({
      SearchPollGames: () => ({
        searchPollGames: [found, { ...found, id: 1, name: 'Bare', desc: '' }],
      }),
    });
    renderPage();
    fireEvent.click(await addGame());
    const sheet = await screen.findByRole('dialog', { name: 'Add a game' });
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wing' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    const rows = await within(sheet).findAllByRole('listitem');
    const described = within(rows[0]).getByText('Birds.');
    expect(described.tagName).toBe('P');
    expect(described).not.toHaveClass('line-clamp-2');
    expect(rows[1].querySelector('p')).toBeNull();
  });

  it('does not search as they type, says when BoardGameGeek has nothing or is unavailable, and wants a name first', async () => {
    const spy = answers({
      SearchPollGames: ({ query }) =>
        query === 'zzzz'
          ? { searchPollGames: [] }
          : gqlError('BoardGameGeek didn’t answer. Try again in a moment.', 'UNAVAILABLE', 503),
    });
    renderPage();
    fireEvent.click(await addGame());
    const sheet = await screen.findByRole('dialog');
    const query = within(sheet).getByLabelText('Search');
    fireEvent.change(query, { target: { value: 'zzzz' } });
    expect(operations(spy).map((o) => o.operationName)).toEqual(['Poll']);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    expect(await within(sheet).findByText('BoardGameGeek has no game by that name.')).toBeInTheDocument();
    fireEvent.change(query, { target: { value: 'wing' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/didn’t answer/);
  });

  it('asks for the first name before adding', async () => {
    const spy = answers({ SearchPollGames: () => ({ searchPollGames: [found] }) });
    renderPage();
    fireEvent.click(await addGame());
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wing' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    fireEvent.click(await within(sheet).findByRole('button', { name: `Add ${found.name}` }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/first name/);
    expect(operations(spy).some((o) => o.operationName === 'AddPollGame')).toBe(false);
  });
});

describe('the poll page: ordering, names and notices', () => {
  const treeOf = (over: Partial<React.ComponentProps<typeof CollectionFixture>> = {}) => (
    <CollectionFixture {...over}>
      <MemoryRouter initialEntries={[`/poll/${ID}`]}>
        <FilterProvider>
          <Routes>
            <Route path="/poll/:id" element={<PollPage />} />
          </Routes>
        </FilterProvider>
      </MemoryRouter>
    </CollectionFixture>
  );
  /** The notice of that role, once it is there: the notice and its message. */
  const shown = async (role: 'alert' | 'status') => {
    await screen.findByRole(role);
    return noticeText(role);
  };
  const noticeText = (role: 'alert' | 'status') => {
    const notice = screen.getByRole(role);
    return { notice, text: notice.querySelector('.notice-text')!.textContent };
  };

  it('puts the games in order of their votes once the games are in, though the poll came first', async () => {
    answers();
    const view = render(treeOf(LOADING));
    await screen.findByText('2 voted');
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    view.rerender(treeOf());
    await screen.findByRole('heading', { level: 2, name: second.name });
    expect(gameNames()).toEqual([second.name, third.name, first.name]);
  });

  it('puts four games in order of their votes, even when that reverses the poll’s own order', async () => {
    answers({
      Poll: () => ({
        poll: poll({
          games: [first.slug, second.slug, third.slug, fourth.slug],
          ballots: [
            { name: 'Sam', picks: [fourth.slug, third.slug, second.slug] },
            { name: 'Dana', picks: [fourth.slug, third.slug] },
            { name: 'Lee', picks: [fourth.slug] },
          ],
        }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 2, name: fourth.name });
    expect(gameNames()).toEqual([fourth.name, third.name, second.name, first.name]);
  });

  it('puts a game in order of its votes when the most-voted one comes last and the next comes first', async () => {
    answers({
      Poll: () => ({
        poll: poll({
          games: [first.slug, second.slug, third.slug],
          ballots: [
            { name: 'Sam', picks: [third.slug, first.slug, second.slug] },
            { name: 'Dana', picks: [third.slug, first.slug] },
            { name: 'Lee', picks: [third.slug] },
          ],
        }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 2, name: third.name });
    expect(gameNames()).toEqual([third.name, first.name, second.name]);
  });

  it('names the leader and its votes, or the leaders when they tie, and says "1 vote" in the singular', async () => {
    answers({
      Poll: () => ({
        poll: poll({
          ballots: [
            { name: 'Sam', picks: [second.slug] },
            { name: 'Dana', picks: [third.slug] },
          ],
        }),
      }),
    });
    const tied = renderPage();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(`${second.name} · ${third.name} tied with 1 vote`),
    );
    tied.unmount();
    vi.restoreAllMocks();

    answers();
    renderPage();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(`${second.name} leads with 2 votes`));
  });

  it('asks only for a first name at the first tick, with no line about the game ticked', async () => {
    answers();
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(second.name)));
    const sheet = await screen.findByRole('dialog', { name: "Who's voting?" });
    expect(within(sheet).queryByText(/Your first tick/)).toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Vote' })).toBeInTheDocument();
  });

  it("offers the name this browser gave before, and the ballot's own name over it", async () => {
    localStorage.setItem('gameroom:name', 'Remembered');
    answers();
    const { unmount } = renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    expect(await screen.findByLabelText(/first name/)).toHaveValue('Remembered');
    unmount();

    answers({ Poll: () => ({ poll: poll({ mine: { name: 'Jordan', picks: [first.slug] } }) }) });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Voting as Jordan. Change name' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByLabelText(/first name/)).toHaveValue('Jordan');
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('starts the name box empty when no one has given a name', async () => {
    answers();
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    expect(await screen.findByLabelText(/first name/)).toHaveValue('');
  });

  it('says it is offline in the warning tone, and asks again on Try again', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try {
      let up = false;
      answers({
        Poll: () => {
          if (!up) throw new Error('offline');
          return { poll: poll() };
        },
      });
      renderPage();
      const { notice, text } = await shown('status');
      expect(text).toBe("You're offline. Open the link again once you're back.");
      expect(notice).toHaveClass('notice-warning');
      up = true;
      fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Friday night' })).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    }
  });

  it('says what went wrong when it is online but the poll did not load, in the error tone', async () => {
    answers({
      Poll: () => {
        throw new Error('down');
      },
    });
    renderPage();
    const { notice, text } = await shown('alert');
    expect(text).toBe('Something went wrong. Try again in a minute.');
    expect(notice).toHaveClass('notice-error');
  });

  it('says a tick that did not save, with why while that is all it knows, and plainly once the poll is read again', async () => {
    let polls = 0;
    answers({
      Poll: () => {
        polls++;
        // The first read is the page's; the read after the failed write never answers.
        if (polls === 2) return new Promise(() => {});
        return { poll: poll({ mine: { name: 'Jordan', picks: [] } }) };
      },
      SetBallot: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500),
    });
    const { unmount } = renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    const withReason = await shown('alert');
    expect(withReason.text).toBe("That tick didn't save, so it was undone. Server error");
    expect(withReason.notice).toHaveClass('notice-error');
    unmount();

    polls = 100;
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    const plain = await shown('alert');
    await waitFor(() => expect(noticeText('alert').text).toBe("That tick didn't save, so it was undone."));
    expect(plain.notice).toBeInTheDocument();
  });

  it('asks for the games again when they did not load', async () => {
    answers();
    const reload = vi.fn();
    renderPage({ ...LOADING, collectionStatus: 'failed', reload });
    const { notice, text } = await shown('alert');
    expect(text).toBe("The games didn't load. Check your connection and try again.");
    expect(notice).toHaveClass('notice-error');
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('says nothing is wrong while the poll is still coming in', async () => {
    stubGraphql({ Poll: () => new Promise(() => {}) });
    renderPage();
    expect(await screen.findByLabelText('Loading the poll')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.queryByText('The poll did not load.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/No votes yet/)).not.toBeInTheDocument();
    // Nor the games' list or the link under it, with no poll yet.
    expect(screen.queryByText(new RegExp(`/poll/${ID}`))).not.toBeInTheDocument();
  });

  it('adds a game as the name a friend voted with, whatever name the device holds', async () => {
    setDisplayName('Someone else');
    const spy = answers({
      SearchPollGames: () => ({
        searchPollGames: [
          { bggId: 266192, name: 'Wingspan', year: 2019, players: '1–5', dur: '1 hr', desc: 'Birds.', img: null },
        ],
      }),
      AddPollGame: () => ({ addPollGame: poll({ mine: { name: 'Jordan', picks: [first.slug] } }) }),
      Poll: () => ({ poll: poll({ mine: { name: 'Jordan', picks: [first.slug] } }) }),
    });
    renderPage();
    fireEvent.click(await addGame());
    const sheet = await screen.findByRole('dialog', { name: 'Add a game' });
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wingspan' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add Wingspan' }));
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'AddPollGame')).toBe(true));
    expect(operations(spy).find((o) => o.operationName === 'AddPollGame')?.variables).toMatchObject({
      name: 'Jordan',
    });
  });
});

describe('the poll page, for the owner and a mouse', () => {
  const asOwner = () =>
    render(
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: async () => {} }}>
        <CollectionFixture collection={WEIGHED_GAMES}>
          <MemoryRouter initialEntries={[`/poll/${ID}`]}>
            <FilterProvider>
              <Routes>
                <Route path="/poll/:id" element={<PollPage />} />
              </Routes>
            </FilterProvider>
          </MemoryRouter>
        </CollectionFixture>
      </AuthContext.Provider>,
    );

  it("opens the edit sheet from a row's pencil", async () => {
    answers();
    asOwner();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    fireEvent.click(screen.getByRole('button', { name: `Edit ${first.name}` }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it("closes a row's pop-up again", async () => {
    answers();
    asOwner();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    fireEvent.click(screen.getByRole('button', { name: `More about ${first.name}` }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it("opens the edit sheet from a card's own pencil from the tablet up", async () => {
    stubMatchMedia(false);
    answers();
    asOwner();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    fireEvent.click(screen.getByRole('button', { name: `Edit ${first.name}` }));
    await loaded(import('../components/EditGameSheet'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('opens the pop-up from a card from the tablet up', async () => {
    stubMatchMedia(false);
    answers();
    asOwner();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    fireEvent.click(screen.getByRole('button', { name: `More about ${first.name}` }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('shows who voted while a mouse is over the tick, and hides it when it leaves', async () => {
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    const tick = tickOf(second.name);
    fireEvent.pointerEnter(tick, { pointerType: 'touch' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerEnter(tick, { pointerType: 'mouse' });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Sam, Dana');
    fireEvent.pointerLeave(tick);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('the poll page, trying again', () => {
  it('shows it is loading again while the poll is asked for a second time', async () => {
    let up = false;
    let release = () => {};
    answers({
      Poll: () => {
        if (!up) throw new Error('down');
        return new Promise((resolve) => (release = () => resolve({ poll: poll() })));
      },
    });
    renderPage();
    const notice = await screen.findByRole('alert');
    up = true;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status', { name: 'Loading the poll' })).toBeInTheDocument();
    await vi.waitFor(() => expect(release).toBeDefined());
    release();
    expect(await screen.findByRole('heading', { level: 1, name: 'Friday night' })).toBeInTheDocument();
  });

  it('drops the unsaved notice and shows the tick as soon as it is tried again', async () => {
    localStorage.setItem('gameroom:name', 'Ann');
    let up = false;
    answers({
      SetBallot: () => {
        if (!up) throw new Error('down');
        return new Promise(() => {});
      },
    });
    renderPage();
    fireEvent.click(await waitFor(() => tickOf(first.name)));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Vote' }));
    const notice = await screen.findByRole('alert');
    up = true;
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true');
  });
});
