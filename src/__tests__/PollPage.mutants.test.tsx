import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import PollPage from '../components/PollPage';
import type { PollData } from '../client/pollApi';
import { FilterProvider } from '../context/FilterContext';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The poll page (#291): games, ticks, the first tick's name and errors.

const ID = '0123456789abcdef';
const [first, second, third] = SHELF;

const poll = (over: Partial<PollData> = {}): PollData => ({
  id: ID,
  title: 'Friday night',
  games: [first.slug, second.slug, third.slug],
  addedGames: [],
  closesAt: new Date(2030, 0, 8).getTime(),
  ballots: [
    { name: 'Sam', picks: [second.slug, third.slug], alias: null },
    { name: 'Dana', picks: [second.slug], alias: null },
  ],
  mine: null,
  filters: null,
  masked: false,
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

const gameNames = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
const tickOf = (name: string) => screen.getByRole('button', { name: (label) => label.startsWith(`Vote for ${name}`) });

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

// The home page's hero is a header too.
const header = () => screen.getByText(/\d voted/).closest('header') as HTMLElement;
const lead = () => header().querySelector('.text-award-fg');
// The loading rows are a status too, a busy one.
const findLeader = () => screen.findByRole('status', { busy: false });

describe('the poll page, exactly', () => {
  it.each([
    [
      'tied',
      [
        { name: 'Sam', picks: [second.slug], alias: null },
        { name: 'Dana', picks: [third.slug], alias: null },
      ],
      `${second.name} · ${third.name} tied with 1 vote`,
    ],
    [
      'ahead by one vote, in the singular',
      [{ name: 'Sam', picks: [second.slug], alias: null }],
      `${second.name} leads with 1 vote`,
    ],
    ['ahead by more', poll().ballots, `${second.name} leads with 2 votes`],
  ])('writes the leader into the header, %s', async (_how, ballots, words) => {
    answers({ Poll: () => ({ poll: poll({ ballots }) }) });
    renderPage();
    await findLeader();
    expect(lead()?.textContent).toBe(`🏆 ${words}`);
    expect(document.querySelector('[role="status"]')!.textContent).toBe(`🏆${words}`);
  });

  it('names no leader before anyone has voted', async () => {
    answers({ Poll: () => ({ poll: poll({ ballots: [] }) }) });
    renderPage();
    await screen.findByText(/No votes yet/);
    expect(header().textContent).not.toContain('🏆');
    expect(lead()).toBeNull();
    expect(screen.getByText('0 voted')).toBeInTheDocument();
  });

  it.each([true, false])(
    'shows each tick as the voter left it, and who voted, where the screen is phone-size: %s',
    async (phone) => {
      stubMatchMedia(phone);
      answers({ Poll: () => ({ poll: poll({ mine: { name: 'Zed', picks: [second.slug], alias: null } }) }) });
      renderPage();
      await screen.findByRole('heading', { level: 2, name: 'Friday night' });
      expect(tickOf(second.name)).toHaveAttribute('aria-pressed', 'true');
      expect(tickOf(first.name)).toHaveAttribute('aria-pressed', 'false');
      fireEvent.contextMenu(tickOf(first.name));
      expect(screen.queryByRole('tooltip')).toBeNull();
      fireEvent.contextMenu(tickOf(second.name));
      if (phone) {
        expect(screen.queryByRole('tooltip')).toBeNull();
        expect(screen.getByRole('button', { name: 'Voted by Sam, Dana, Zed' })).toBeInTheDocument();
      } else {
        expect(screen.getByRole('tooltip')).toHaveTextContent(/^Sam, Dana, Zed$/);
      }
    },
  );

  it.each([true, false])('sends a tick as a ballot, wherever the screen is phone-size: %s', async (phone) => {
    stubMatchMedia(phone);
    const spy = answers({
      Poll: () => ({ poll: poll({ mine: { name: 'Sam', picks: [second.slug], alias: null } }) }),
      SetBallot: ({ name, picks }) => ({
        setBallot: poll({ mine: { name: name as string, picks: picks as string[], alias: null } }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 2, name: 'Friday night' });
    fireEvent.click(tickOf(first.name));
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'SetBallot')).toBe(true));
    const write = operations(spy).find((o) => o.operationName === 'SetBallot')!;
    expect(write.variables.picks).toEqual([second.slug, first.slug]);
  });

  it('draws a game a friend added, with no entry in the collection, in a list of its own on a card screen', async () => {
    stubMatchMedia(false);
    const spy = answers({
      Poll: () => ({
        poll: poll({
          games: [first.slug],
          addedGames: [
            {
              key: 'bgg:266192',
              name: 'Wingspan',
              players: '1–5',
              dur: '1 hr 10 min',
              img: null,
              addedBy: 'Dana',
              awards: [],
            },
          ],
          ballots: [{ name: 'Dana', picks: ['bgg:266192'], alias: null }],
          mine: { name: 'Zed', picks: ['bgg:266192'], alias: null },
        }),
      }),
      SetBallot: ({ name, picks }) => ({
        setBallot: poll({ mine: { name: name as string, picks: picks as string[], alias: null } }),
      }),
    });
    renderPage();
    await screen.findByRole('heading', { level: 2, name: 'Friday night' });
    expect(gameNames()).toEqual(['Wingspan', first.name]);
    expect(tickOf('Wingspan')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.contextMenu(tickOf('Wingspan'));
    expect(screen.getByRole('tooltip')).toHaveTextContent(/^Dana, Zed$/);
    fireEvent.click(tickOf('Wingspan'));
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'SetBallot')).toBe(true));
    const write = operations(spy).find((o) => o.operationName === 'SetBallot')!;
    expect(write.variables.picks).toEqual([]);
    cleanup();
    renderPage();
    await screen.findByRole('heading', { level: 2, name: 'Friday night' });
    const wing = tickOf('Wingspan');
    fireEvent.contextMenu(wing);
    expect(screen.getAllByRole('tooltip')).toHaveLength(1);
  });
});
