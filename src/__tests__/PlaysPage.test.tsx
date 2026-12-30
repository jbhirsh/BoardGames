import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlaysPage from '../components/PlaysPage';
import { AuthContext } from '../context/authContextValue';
import { PlayLogContext, type PlayLog } from '../context/playLogValue';
import type { ShownPlay } from '../utils/playLog';
import { CollectionFixture } from './helpers/GamesFixture';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { fakeLog } from './helpers/padLog';
import { SHELF } from './helpers/collection';

// The owner's log page (#627): plays by month, one game's, unsent ones, and
// what others can't do there.

const P = (name: string, score: number | null, won = false) => ({ name, score, won });
const play = (id: string, gameId: string, playedOn: string, players: ShownPlay['players'], part = ''): ShownPlay => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  gameId,
  part,
  playedOn,
  createdAt: Number(id),
  players,
  houseRules: [],
});
const PLAYS = [
  play('1', 'azul', '2026-12-21', [P('Jess', 97), P('Maya', 99, true), P('Sam', 65)]),
  play('2', 'catan', '2026-12-14', [P('Sam', null), P('Leo', null, true)]),
  play('3', 'card-deck', '2026-11-30', [P('Jess', null, true), P('Ana', null)], 'hearts'),
];

let log: PlayLog = fakeLog();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  log = fakeLog();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Where the page's router is. */
function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Where">{pathname + search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

function page(path = '/plays', { admin = true, loaded = true } = {}) {
  return (
    <AuthContext.Provider value={{ admin, loaded, refresh: async () => {} }}>
      <PlayLogContext.Provider value={log}>
        <CollectionFixture>
          <MemoryRouter initialEntries={['/', path]} initialIndex={1}>
            <Routes>
              <Route
                path="/plays"
                element={
                  <>
                    <PlaysPage />
                    <Where />
                  </>
                }
              />
              <Route path="/sign-in" element={<h1>Sign in page</h1>} />
              <Route path="/" element={<h1>The collection</h1>} />
            </Routes>
          </MemoryRouter>
        </CollectionFixture>
      </PlayLogContext.Provider>
    </AuthContext.Provider>
  );
}

const stubPlays = (plays: ShownPlay[] = PLAYS) => stubGraphql({ Plays: () => ({ plays }) });
const rows = () => screen.getAllByRole('listitem').map((li) => li.textContent);

describe('the log page', () => {
  it('lists the plays by month, newest first, the winners first and crowned, with their totals', async () => {
    stubPlays();
    render(page());
    expect(await screen.findByRole('heading', { name: 'December' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeInTheDocument();
    expect(screen.getByText('3 plays')).toBeInTheDocument();
    const december = screen.getByRole('region', { name: 'December' });
    expect(
      within(december)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['AzulMaya 99, Jess 97, Sam 65Today', 'CatanLeo, SamDec 14']);
    const november = screen.getByRole('region', { name: 'November' });
    expect(within(november).getByRole('listitem')).toHaveTextContent('HeartsJess, AnaNov 30');
    expect(document.title).toBe('History · The Game Room');
    expect(screen.queryByText('No plays yet')).toBeNull();
    expect(screen.getByRole('button', { name: /^Catan/ }).querySelector('svg')).not.toBeNull();
  });

  it('leads to the play stats and the dusty shelf, from one game’s plays too', async () => {
    stubPlays();
    const { unmount } = render(page());
    await screen.findByText('3 plays');
    const more = within(screen.getByRole('navigation', { name: 'More from the log' })).getAllByRole('link');
    expect(more.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Play stats', '/stats'],
      ['Dusty shelf', '/shelf'],
    ]);
    for (const link of more) expect(link.querySelector('svg')).not.toBeNull();
    unmount();
    render(page('/plays?game=azul'));
    await screen.findByText('1 play');
    expect(screen.getByRole('link', { name: 'Play stats' })).toHaveAttribute('href', '/stats');
    expect(screen.getByRole('link', { name: 'Dusty shelf' })).toHaveAttribute('href', '/shelf');
  });

  it('marks a play nobody won as lost', async () => {
    stubPlays([play('4', 'pandemic', '2026-12-20', [P('Jess', null), P('Sam', null)])]);
    render(page());
    expect(await screen.findByText('1 play')).toBeInTheDocument();
    expect(rows()).toEqual(['PandemicJess, Sam · LostDec 20']);
  });

  it('shows one game’s plays from its pop-up, with a chip that clears to every game’s', async () => {
    stubPlays();
    render(page('/plays?game=azul'));
    expect(await screen.findByText('1 play')).toBeInTheDocument();
    expect(rows()).toEqual(['AzulMaya 99, Jess 97, Sam 65Today']);
    fireEvent.click(screen.getByRole('button', { name: "Showing Azul's plays: show every game's" }));
    expect(screen.getByRole('status', { name: 'Where' })).toHaveTextContent(/^\/plays$/);
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /^Showing/ })).toBeNull();
    // The chip's game took the address's place: Back leaves the log, rather than bringing the chip back.
    fireEvent.click(screen.getByRole('button', { name: 'Browser back' }));
    expect(screen.getByRole('heading', { name: 'The collection' })).toBeInTheDocument();
  });

  it('says so when there are no plays yet, or none of that game', async () => {
    stubPlays([]);
    const { unmount } = render(page());
    expect(await screen.findByText('No plays yet')).toBeInTheDocument();
    expect(screen.getByText('No plays yet').parentElement!.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/(?<!\d)\d+ plays?$/)).toBeNull();
    unmount();
    stubPlays();
    render(page('/plays?game=7-wonders'));
    expect(await screen.findByText('No plays of 7 Wonders yet')).toBeInTheDocument();
  });

  it('says nothing is there until the plays have come', () => {
    stubGraphql({ Plays: () => new Promise(() => {}) });
    render(page());
    expect(screen.queryByText('No plays yet')).toBeNull();
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('says why the plays didn’t come, and asks again at Try again', async () => {
    let fail = true;
    const spy = stubGraphql({
      Plays: () => (fail ? gqlError('The log is resting', 'INTERNAL_SERVER_ERROR', 500) : { plays: PLAYS }),
    });
    render(page());
    expect(await screen.findByRole('alert')).toHaveTextContent('The log is resting');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('3 plays')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(operations(spy).filter((o) => o.operationName === 'Plays')).toHaveLength(2);
  });

  it('shows what the phone hasn’t sent yet as if it had, marked, and asks again as the queue moves', async () => {
    const fresh = play('9', 'azul', '2026-12-20', [P('Ana', null, true)]);
    log = {
      ...fakeLog(),
      pending: [
        { kind: 'log', play: fresh },
        { kind: 'delete', id: PLAYS[1].id },
      ],
      waiting: 2,
    };
    let server = PLAYS;
    let answer: () => void = () => {};
    const spy = stubGraphql({
      Plays: () => new Promise((r) => (answer = () => r({ plays: server }))),
    });
    const { rerender } = render(page());
    await act(() => Promise.resolve(answer()));
    expect(rows()).toEqual([
      'AzulMaya 99, Jess 97, Sam 65Today',
      'AzulAnaNot sent yet,Dec 20',
      'HeartsJess, AnaNov 30',
    ]);
    // Both sent: until the list is answered again, they still show as sent, not as they were.
    server = [PLAYS[0], { ...fresh, createdAt: 9 }, PLAYS[2]];
    log = { ...log, pending: [], waiting: 0 };
    rerender(page());
    expect(rows()).toEqual(['AzulMaya 99, Jess 97, Sam 65Today', 'AzulAnaDec 20', 'HeartsJess, AnaNov 30']);
    await act(() => Promise.resolve(answer()));
    expect(rows()).toEqual(['AzulMaya 99, Jess 97, Sam 65Today', 'AzulAnaDec 20', 'HeartsJess, AnaNov 30']);
    expect(operations(spy).filter((o) => o.operationName === 'Plays')).toHaveLength(2);
  });

  it.each([
    ['queued', 'status', 'A play waits on this phone, to send once it’s online'],
    ['failed', 'alert', 'A play waits on this phone: sending didn’t work'],
    ['signin', 'status', 'A play waits on this phone: sign in again to send'],
  ] as const)('says when a play waiting on the phone is %s', async (status, role, text) => {
    const fresh = play('9', 'azul', '2026-12-20', [P('Ana', null, true)]);
    const base = fakeLog();
    log = { ...base, pending: [{ kind: 'log', play: fresh }], waiting: 1, status: () => status };
    stubPlays();
    render(page());
    expect(await screen.findByText(text.replace(/’/g, "'"))).toBeInTheDocument();
    expect(
      screen
        .getAllByRole(role)
        .map((n) => n.textContent)
        .join(' '),
    ).toContain(text.replace(/’/g, "'"));
    if (status === 'failed') {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(base.retry).toHaveBeenCalledTimes(1);
    }
    if (status === 'signin') {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(screen.getByRole('heading', { name: 'Sign in page' })).toBeInTheDocument();
    }
  });

  it('counts the plays waiting, and offers nothing to do while they wait to go online', async () => {
    const one = play('8', 'azul', '2026-12-19', [P('Ana', null, true)]);
    const two = play('9', 'azul', '2026-12-20', [P('Ana', null, true)]);
    log = {
      ...fakeLog(),
      pending: [
        { kind: 'log', play: one },
        { kind: 'log', play: two },
      ],
      waiting: 2,
      status: () => 'queued',
    };
    stubPlays();
    render(page());
    expect(await screen.findByText("2 plays wait on this phone, to send once it's online")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
  });

  it('never lets an older answer write over a newer one', async () => {
    const answers: ((plays: ShownPlay[]) => void)[] = [];
    stubGraphql({ Plays: () => new Promise((r) => answers.push((plays) => r({ plays }))) });
    const { rerender } = render(page());
    log = { ...log, pending: [] };
    rerender(page());
    await act(async () => {});
    expect(answers).toHaveLength(2);
    await act(() => Promise.resolve(answers[1]([PLAYS[1]])));
    await act(() => Promise.resolve(answers[0](PLAYS)));
    expect(rows()).toEqual(['CatanLeo, SamDec 14']);
  });

  it('says nothing of the queue when the plays waiting are on their way', async () => {
    const fresh = play('9', 'azul', '2026-12-20', [P('Ana', null, true)]);
    log = { ...fakeLog(), pending: [{ kind: 'log', play: fresh }], waiting: 1, status: () => 'sending' };
    stubPlays();
    render(page());
    await screen.findByText('Dec 20');
    expect(screen.queryByText(/on this phone/)).toBeNull();
  });

  it.each([
    ['dropped', "A play wasn't saved, as its game has left the collection"],
    ['refused', "A play wasn't saved: the log can't take it"],
  ] as const)('says when a play this visit saved was %s', async (status, text) => {
    // Every play reads as never taken, but only one this visit queued is said so.
    log = { ...fakeLog(), status: () => status };
    stubPlays();
    render(page());
    fireEvent.click(await screen.findByRole('button', { name: /^Catan/ }));
    expect(screen.queryByText(text)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });

  it('opens a play to edit it', async () => {
    stubPlays();
    render(page());
    fireEvent.click(await screen.findByRole('button', { name: /^Catan/ }));
    const sheet = screen.getByRole('dialog', { name: 'Edit a play of Catan' });
    expect(within(sheet).getByRole('button', { name: /^Who played/ })).toHaveTextContent('Leo,Sam');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close Edit play' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('logs a play: which game first, then its sheet', async () => {
    stubPlays();
    render(page());
    await screen.findByText('3 plays');
    fireEvent.click(screen.getByRole('button', { name: 'Log a play' }));
    const picker = screen.getByRole('dialog', { name: 'Log a play' });
    fireEvent.change(within(picker).getByRole('searchbox', { name: 'Search games' }), { target: { value: 'hea' } });
    expect(
      within(picker)
        .getAllByRole('button', { name: /./ })
        .map((b) => b.textContent),
    ).toContain('Hearts');
    fireEvent.change(within(picker).getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(within(picker).getByText('No game on the shelf by that name')).toBeInTheDocument();
    fireEvent.change(within(picker).getByRole('searchbox'), { target: { value: '  AZ ' } });
    const azulArt = SHELF.find((g) => g.slug === 'azul')!.img!;
    expect(within(picker).getByRole('button', { name: 'Azul' }).querySelector('img')).toHaveAttribute('src', azulArt);
    fireEvent.click(within(picker).getByRole('button', { name: 'Azul' }));
    expect(screen.getByRole('dialog', { name: 'Log a play of Azul' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Log a play' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes the game picker on its ✕', async () => {
    stubPlays();
    render(page());
    await screen.findByText('3 plays');
    fireEvent.click(screen.getByRole('button', { name: 'Log a play' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Log a play' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('logs a play of the game it’s showing without asking which', async () => {
    stubPlays();
    render(page('/plays?game=azul'));
    await screen.findByText('1 play');
    fireEvent.click(screen.getByRole('button', { name: 'Log a play' }));
    expect(screen.getByRole('dialog', { name: 'Log a play of Azul' })).toBeInTheDocument();
  });

  it('asks which game inside a box of games, showing the box’s plays', async () => {
    stubPlays();
    render(page('/plays?game=card-deck'));
    await screen.findByText('1 play');
    fireEvent.click(screen.getByRole('button', { name: 'Log a play' }));
    const picker = screen.getByRole('dialog', { name: 'Log a play' });
    expect(within(picker).getByRole('button', { name: 'Hearts' })).toBeInTheDocument();
    expect(within(picker).queryByRole('button', { name: 'Azul' })).toBeNull();
  });

  it('asks which game for a game the shelf doesn’t hold', async () => {
    stubPlays();
    render(page('/plays?game=gone'));
    await screen.findByText('No plays of gone yet');
    fireEvent.click(screen.getByRole('button', { name: 'Log a play' }));
    expect(
      within(screen.getByRole('dialog', { name: 'Log a play' })).getByRole('button', { name: 'Azul' }),
    ).toBeVisible();
  });

  it('shows anyone else the plays to read, with nothing to log, change or open', async () => {
    stubPlays();
    render(page('/plays', { admin: false }));
    expect(await screen.findByText('3 plays')).toBeInTheDocument();
    expect(rows()[0]).toBe('AzulMaya 99, Jess 97, Sam 65Today');
    expect(screen.queryByRole('button', { name: 'Log a play' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'December' })).queryByRole('button')).toBeNull();
    const more = within(screen.getByRole('navigation', { name: 'More from the log' })).getAllByRole('link');
    expect(more.map((a) => a.getAttribute('href'))).toEqual(['/stats']);
  });

  it('shows its header in grey while the session is asked', () => {
    const spy = stubPlays();
    const { container } = render(page('/plays', { admin: false, loaded: false }));
    expect(screen.queryByRole('heading', { name: 'This box is empty' })).toBeNull();
    expect(container.querySelector('header')).not.toBeNull();
    expect(container.querySelector('.rules-box-art')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Log a play' })).toBeNull();
    expect(operations(spy)).toEqual([]);
  });

  it('drops an answer that comes after the page has gone', async () => {
    let answer: (v: unknown) => void = () => {};
    stubGraphql({ Plays: () => new Promise((r) => (answer = r)) });
    const { unmount } = render(page());
    unmount();
    await act(() => Promise.resolve(answer({ plays: PLAYS })));
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});
