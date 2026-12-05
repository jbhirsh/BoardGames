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
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The poll page (#291): the games a poll holds, who ticked what, the first
// tick's name, and what it says when something goes wrong.

const ID = '0123456789abcdef';
const [first, second, third] = SHELF;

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

const card = (name: string) => screen.getByRole('heading', { name }).closest('li')!;
const tickOf = (name: string) => screen.getByRole('button', { name: (label) => label.startsWith(`Vote for ${name}`) });

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
});
afterEach(() => {
  vi.restoreAllMocks();
});

const answers = (over: Handlers = {}) => stubGraphql({ Poll: () => ({ poll: poll() }), ...over });

describe('the poll page', () => {
  it('shows its title, the games most voted first, who voted, and the leader', async () => {
    answers();
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Friday night' })).toBeInTheDocument();
    const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(names).toEqual([second.name, third.name, first.name]);
    expect(within(card(second.name)).getByText('Sam')).toBeInTheDocument();
    expect(within(card(second.name)).getByText('Dana')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(`Leading${second.name}2 votes`);
    expect(screen.getByText('2 voted')).toBeInTheDocument();
    expect(screen.getByText(/^Closes Jan 8/)).toBeInTheDocument();
  });

  it("opens the collection's full entry on More, and shows the game's difficulty", async () => {
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    const more = within(card(first.name)).getByRole('button', { name: `More about ${first.name}` });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    for (const section of first.detail) {
      expect(within(card(first.name)).getByRole('heading', { name: section.heading })).toBeInTheDocument();
    }
  });

  it("shows each game's difficulty, and its tools and rules under More", async () => {
    answers();
    renderPage({ collection: WEIGHED_GAMES });
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    const label = difficultyOf(WEIGHED_GAMES.find((g) => g.slug === first.slug)!)!;
    expect(within(card(first.name)).getByText(label)).toBeInTheDocument();
    expect(within(card(first.name)).queryByRole('link', { name: `Play ${first.name}` })).toBeNull();
    fireEvent.click(within(card(first.name)).getByRole('button', { name: `More about ${first.name}` }));
    expect(within(card(first.name)).getByRole('link', { name: `Play ${first.name}` })).toBeInTheDocument();
  });

  it('names each vote button for its count, draws the count only once there is one, and lists voters only when there are some', async () => {
    answers();
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    expect(tickOf(second.name)).toHaveAttribute('aria-label', `Vote for ${second.name} (2 votes)`);
    expect(tickOf(second.name)).toHaveAttribute('data-count', '2');
    expect(tickOf(third.name)).toHaveAttribute('aria-label', `Vote for ${third.name} (1 vote)`);
    expect(tickOf(first.name)).toHaveAttribute('aria-label', `Vote for ${first.name} (0 votes)`);
    expect(tickOf(first.name)).not.toHaveAttribute('data-count');
    expect(within(card(first.name)).queryByRole('list')).toBeNull();
    expect(within(card(second.name)).getByRole('list', { name: `Who voted for ${second.name}` })).toBeInTheDocument();
  });

  it('shows the poll link as text under the list, without its scheme, and holds Copy link and Add a game back until the games are in', async () => {
    answers();
    const { unmount } = renderPage();
    // Before the poll has come, there is nothing to share or add to.
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Add a game' })).toBeNull();
    await screen.findByRole('heading', { level: 1, name: 'Friday night' });
    expect(await screen.findByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByText(`${window.location.host}/poll/${ID}`)).toBeInTheDocument();
    unmount();
    const loading = renderPage(LOADING);
    await screen.findByLabelText('Loading the poll');
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Add a game' })).toBeNull();
    loading.unmount();
    renderPage({ ...LOADING, collectionStatus: 'failed' });
    await screen.findByText(/The games didn't load/);
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Add a game' })).toBeNull();
  });

  it("puts Add a game on the pills' line", async () => {
    answers();
    renderPage();
    const pills = (await screen.findByText('2 voted')).parentElement!;
    expect(pills).toContainElement(screen.getByRole('button', { name: '+ Add a game' }));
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
    expect(within(sheet).getByText(`Your first tick: ${first.name}`)).toBeInTheDocument();
    fireEvent.change(within(sheet).getByLabelText(/first name/), { target: { value: ' Jordan ' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Vote' }));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    const [, ballot] = operations(spy);
    expect(ballot.operationName).toBe('SetBallot');
    expect(ballot.variables).toMatchObject({ pollId: ID, name: 'Jordan', picks: [first.slug] });
    expect(String(ballot.variables.voterId)).toMatch(/^[a-zA-Z0-9-]{8,64}$/);
    expect(localStorage.getItem('gameroom:name')).toBe('Jordan');
    expect(await screen.findByText(/Voting as Jordan/)).toBeInTheDocument();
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
    const before = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    fireEvent.click(tickOf(third.name));
    expect(tickOf(third.name)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tickOf(first.name));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'false'));
    await waitFor(() => expect(operations(spy).filter((o) => o.operationName === 'SetBallot')).toHaveLength(2));
    const writes = operations(spy).filter((o) => o.operationName === 'SetBallot');
    expect(writes[0].variables.picks).toEqual([first.slug, third.slug]);
    expect(writes[1].variables.picks).toEqual([third.slug]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(before);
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
    expect(screen.getByText(/Voting as Jordan/)).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole('button', { name: 'Vote' }));
    await waitFor(() => expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'true'));
    // A refetch begun now answers after the next write: it is the older, and is dropped.
    late = true;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    fireEvent.click(tickOf(second.name));
    await waitFor(() => expect(operations(spy).filter((o) => o.operationName === 'SetBallot')).toHaveLength(2));
    await waitFor(() => expect(tickOf(second.name)).toHaveAttribute('aria-pressed', 'true'));
    release();
    await waitFor(() => expect(operations(spy).filter((o) => o.operationName === 'Poll')).toHaveLength(2));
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
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText(/first name/), { target: { value: 'Jo' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText(/Voting as Jo/)).toBeInTheDocument());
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
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Wingspan', first.name]);
    expect(screen.getByText('Added by Dana · from BoardGameGeek')).toBeInTheDocument();
  });

  it('copies the poll’s link', async () => {
    answers();
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Copy link' }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/poll/${ID}`),
    );
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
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
              key: `bgg:${bggId}`,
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
    fireEvent.click(await screen.findByRole('button', { name: '+ Add a game' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add a game' });
    fireEvent.change(within(sheet).getByLabelText('Your first name'), { target: { value: 'Dana' } });
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wingspan' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    const result = await within(sheet).findByText(found.name, { exact: false });
    expect(result).toHaveTextContent(`${found.name} (2019)`);
    expect(within(sheet).getByText('1–5 players · 1 hr 10 min')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: `Add ${found.name}` }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Added by Dana · from BoardGameGeek')).toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole('button', { name: '+ Add a game' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add a game' });
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wing' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    const rows = await within(sheet).findAllByRole('listitem');
    const described = within(rows[0]!).getByText('Birds.');
    expect(described.tagName).toBe('P');
    expect(described).toHaveClass('line-clamp-2');
    expect(rows[1]!.querySelector('p')).toBeNull();
  });

  it('does not search as they type, says when BoardGameGeek has nothing or is unavailable, and wants a name first', async () => {
    const spy = answers({
      SearchPollGames: ({ query }) =>
        query === 'zzzz'
          ? { searchPollGames: [] }
          : gqlError('BoardGameGeek didn’t answer. Try again in a moment.', 'UNAVAILABLE', 503),
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '+ Add a game' }));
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
    fireEvent.click(await screen.findByRole('button', { name: '+ Add a game' }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: 'wing' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
    fireEvent.click(await within(sheet).findByRole('button', { name: `Add ${found.name}` }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(/first name/);
    expect(operations(spy).some((o) => o.operationName === 'AddPollGame')).toBe(false);
  });
});
