import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WinBanner from '../components/WinBanner';
import { SAVED_LINE_MS } from '../components/PlaySavedLine';
import { PlayLogProvider, QUEUE_KEY } from '../context/PlayLogContext';
import { PadGameContext } from '../context/playLogValue';
import { usePlayLog } from '../context/usePlayLog';
import { useNewPlay } from '../hooks/useSaveToLog';
import type { LoggedPlay } from '../utils/playQueue';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';
import { waitForHook } from './helpers/waitForHook';

// The phone's play log (#627): the save queue and the line under results.

vi.mock('../client/tableSound', () => ({ playFanfare: vi.fn() }));

const play = (id: string, over: Partial<LoggedPlay> = {}): LoggedPlay => ({
  id,
  gameId: 'azul',
  part: '',
  playedOn: '2026-12-19',
  players: [
    { name: 'Jess', score: 61, won: true },
    { name: 'Sam', score: 48, won: false },
  ],
  ...over,
});

const ok: Handlers = {
  LogPlay: ({ play: p }) => ({ logPlay: { id: (p as LoggedPlay).id } }),
  EditPlay: ({ play: p }) => ({ editPlay: { id: (p as LoggedPlay).id } }),
  DeletePlay: () => ({ deletePlay: true }),
};

let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});
afterEach(() => {
  // Unmounted first, so no banner left from a test saves again into the next one's storage.
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

const provider = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <PlayLogProvider>{children}</PlayLogProvider>
  </MemoryRouter>
);
// React's own way to its next turn, taken before a test fakes the timers.
const realImmediate = setImmediate;
/**
 * `vi.waitFor`, which looks again only each 50 ms unless told. React then gets a turn: a line can show
 * just before the effect that starts its fade has run.
 */
const soon = async (check: () => void) => {
  await vi.waitFor(check, { interval: 5 });
  await new Promise<void>((turn) => realImmediate(turn));
};
const stored = () => JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as unknown[];

describe('PlayLogProvider', () => {
  it('sends a save, and says it’s saved', async () => {
    const spy = stubGraphql(ok);
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.log(play('a')));
    expect(result.current.status('a')).toBe('sending');
    await waitForHook(() => expect(result.current.status('a')).toBe('saved'));
    expect(operations(spy)).toEqual([
      expect.objectContaining({ operationName: 'LogPlay', variables: { play: play('a') } }),
    ]);
    expect([result.current.waiting, localStorage.getItem(QUEUE_KEY)]).toEqual([0, null]);
  });

  it('sends an edit without its game, and a delete by id', async () => {
    const spy = stubGraphql(ok);
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.edit(play('a', { part: 'hearts' })));
    await waitForHook(() => expect(result.current.status('a')).toBe('saved'));
    act(() => result.current.remove('a'));
    await waitForHook(() => expect(result.current.status('a')).toBe('undone'));
    const { id, part, playedOn, players: sent } = play('a', { part: 'hearts' });
    const edit = { id, part, playedOn, players: sent };
    expect(operations(spy).map((o) => [o.operationName, o.variables])).toEqual([
      ['EditPlay', { play: edit }],
      ['DeletePlay', { id: 'a' }],
    ]);
  });

  it('keeps what it can’t send while offline, and sends it once the phone is back online', async () => {
    online = false;
    const spy = stubGraphql({
      ...ok,
      LogPlay: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.log(play('a')));
    await waitForHook(() => expect(result.current.status('a')).toBe('queued'));
    expect([result.current.waiting, stored()]).toEqual([1, [{ kind: 'log', play: play('a') }]]);
    online = true;
    stubGraphql(ok);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitForHook(() => expect(result.current.status('a')).toBe('saved'));
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
    expect(operations(spy)).toHaveLength(1);
  });

  it('sends what an earlier visit left, on opening and when the app comes back to the front', async () => {
    localStorage.setItem(QUEUE_KEY, JSON.stringify([{ kind: 'log', play: play('a') }]));
    stubGraphql({ LogPlay: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    expect(result.current.status('a')).toBe('queued');
    await waitForHook(() => expect(result.current.status('a')).toBe('failed'));
    const spy = stubGraphql(ok);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(operations(spy)).toEqual([]);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitForHook(() => expect(result.current.status('a')).toBe('saved'));
  });

  it('sends nothing for a play deleted before its save went', async () => {
    online = false;
    stubGraphql({
      LogPlay: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.log(play('a')));
    await waitForHook(() => expect(result.current.status('a')).toBe('queued'));
    const spy = stubGraphql(ok);
    act(() => result.current.remove('a'));
    expect([result.current.status('a'), result.current.waiting]).toEqual(['undone', 0]);
    expect(operations(spy)).toEqual([]);
  });

  it('waits for a sign-in on a lapsed session, keeping the play, and Try again sends it', async () => {
    stubGraphql({ ...ok, LogPlay: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => {
      result.current.log(play('a'));
      result.current.log(play('b'));
    });
    await waitForHook(() => expect(result.current.status('a')).toBe('signin'));
    expect([result.current.status('b'), result.current.waiting]).toEqual(['signin', 2]);
    stubGraphql(ok);
    act(() => result.current.retry());
    await waitForHook(() => expect(result.current.status('b')).toBe('saved'));
    expect(result.current.status('a')).toBe('saved');
  });

  it('drops a play its game is gone for, saying so, and goes on to the next', async () => {
    const spy = stubGraphql({
      ...ok,
      LogPlay: ({ play: p }) =>
        (p as LoggedPlay).id === 'a'
          ? gqlError('That game isn’t on the site now.', 'NO_GAME', 404)
          : { logPlay: { id: 'b' } },
    });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => {
      result.current.log(play('a'));
      result.current.log(play('b'));
    });
    await waitForHook(() => expect(result.current.status('b')).toBe('saved'));
    expect(result.current.status('a')).toBe('dropped');
    expect(operations(spy)).toHaveLength(2);
  });

  it('sends a delete queued behind its save once the save is in, then says undone', async () => {
    let answer: (r: Response) => void = () => {};
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise<Response>((resolve) => {
          const body = JSON.parse(init?.body as string) as { operationName: string };
          if (body.operationName === 'LogPlay') answer = resolve;
          else resolve(Response.json({ data: { deletePlay: true } }));
        }),
    );
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.log(play('a')));
    act(() => result.current.remove('a'));
    expect(result.current.waiting).toBe(2);
    await act(() => Promise.resolve(answer(Response.json({ data: { logPlay: { id: 'a' } } }))));
    await waitForHook(() => expect(result.current.status('a')).toBe('undone'));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['LogPlay', 'DeletePlay']);
  });

  it('clears what is waiting, as signing out does', async () => {
    online = false;
    stubGraphql({
      LogPlay: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.log(play('a')));
    await waitForHook(() => expect(result.current.waiting).toBe(1));
    localStorage.setItem('gameroom:plays:current:azul/', '{}');
    localStorage.setItem('gameroom:plays:current:card-deck/hearts', '{}');
    localStorage.setItem('gameroom:theme', 'dark');
    act(() => result.current.clear());
    expect([result.current.waiting, localStorage.getItem(QUEUE_KEY)]).toEqual([0, null]);
    // The pads' plays go too, and the names in them; nothing else does.
    expect(Object.keys(localStorage)).toEqual(['gameroom:theme']);
  });

  it('says a play the server won’t take for another reason is refused, not that its game is gone', async () => {
    stubGraphql({ LogPlay: () => gqlError('That play breaks a rule.', 'INVALID_PLAY', 400) });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.log(play('a')));
    await waitForHook(() => expect(result.current.status('a')).toBe('refused'));
    expect(result.current.waiting).toBe(0);
  });

  it('saves whole an edit of a play the server never got, and takes a delete of one as done', async () => {
    const spy = stubGraphql({
      ...ok,
      EditPlay: () => gqlError('No such play.', 'NO_PLAY', 404),
      DeletePlay: () => gqlError('No such play.', 'NO_PLAY', 404),
    });
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => result.current.edit(play('a')));
    await waitForHook(() => expect(result.current.status('a')).toBe('saved'));
    expect(operations(spy).map((o) => [o.operationName, o.variables])).toEqual([
      ['EditPlay', expect.anything()],
      ['LogPlay', { play: play('a') }],
    ]);
    act(() => result.current.remove('a'));
    await waitForHook(() => expect(result.current.status('a')).toBe('undone'));
    expect(result.current.waiting).toBe(0);
  });

  it('tries again when another page opens, as after signing in again', async () => {
    stubGraphql({ LogPlay: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    let go!: NavigateFunction;
    const { result } = renderHook(
      () => {
        go = useNavigate();
        return usePlayLog();
      },
      { wrapper: provider },
    );
    act(() => result.current.log(play('a')));
    await waitForHook(() => expect(result.current.status('a')).toBe('signin'));
    const spy = stubGraphql(ok);
    act(() => void go('/sign-in'));
    await waitForHook(() => expect(result.current.status('a')).toBe('saved'));
    expect(operations(spy)).toHaveLength(1);
  });

  it('sends what comes after a clear made while a save was out, and none of what was cleared', async () => {
    let answer: (r: Response) => void = () => {};
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise<Response>((resolve) => {
          const body = JSON.parse(init?.body as string) as { variables: { play: LoggedPlay } };
          if (body.variables.play.id === 'a') answer = resolve;
          else resolve(Response.json({ data: { logPlay: { id: body.variables.play.id } } }));
        }),
    );
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    act(() => {
      result.current.log(play('a'));
      result.current.log(play('b'));
    });
    act(() => {
      result.current.clear();
      result.current.log(play('c'));
    });
    await act(() => Promise.resolve(answer(Response.json({ data: { logPlay: { id: 'a' } } }))));
    await waitForHook(() => expect(result.current.status('c')).toBe('saved'));
    expect(operations(spy).map((o) => (o.variables.play as LoggedPlay).id)).toEqual(['a', 'c']);
    expect(result.current.waiting).toBe(0);
  });

  it('reads a queue it doesn’t know as empty, and asks nothing', () => {
    localStorage.setItem(QUEUE_KEY, '{not json');
    const spy = stubGraphql(ok);
    const { result } = renderHook(() => usePlayLog(), { wrapper: provider });
    expect(result.current.waiting).toBe(0);
    expect(operations(spy)).toEqual([]);
  });

  it('outside its provider saves nothing', () => {
    const { result } = renderHook(() => usePlayLog());
    result.current.log(play('a'));
    result.current.edit(play('a'));
    result.current.remove('a');
    result.current.retry();
    result.current.clear();
    expect([result.current.status('a'), result.current.waiting]).toEqual([undefined, 0]);
  });
});

const players = [
  { name: 'Jess', score: 61, won: true },
  { name: 'Sam', score: 48, won: false },
];

/** A pad's banner on the score page for Azul, its log in a provider, `pad` false for no PadGameContext. */
function Banner({
  result = players,
  pad = true,
  logs = true,
}: {
  result?: typeof players;
  pad?: boolean;
  logs?: boolean;
}) {
  return (
    <PadGameContext.Provider value={pad ? { gameId: 'azul', part: '', logs } : null}>
      <WinBanner headline="Jess wins." detail="61 points" result={result} />
    </PadGameContext.Provider>
  );
}
const page = (children: ReactNode) => provider({ children });
const logged = (spy: ReturnType<typeof stubGraphql>) => operations(spy).map((o) => o.operationName);
/** The line under the banner, if there is one. */
const line = () => document.querySelector('[data-play-line]');

describe('the saved line', () => {
  it('saves the result as the banner shows, says so with Undo, and fades after a few seconds', async () => {
    // Fake from the start, so `soon` advances the line's timers 5 ms a try.
    vi.useFakeTimers();
    const spy = stubGraphql(ok);
    render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS - 500);
    });
    expect(document.querySelector('[data-play-line="saved"]')).not.toHaveClass('opacity-0');
    const sent = operations(spy)[0].variables.play as LoggedPlay;
    expect(sent).toMatchObject({ gameId: 'azul', part: '', players });
    expect(sent.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent.playedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(document.querySelector('[data-play-line="saved"]')).toHaveClass('opacity-0');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByText('Saved to the log')).not.toBeInTheDocument();
  });

  it('edits the same play when a score changes, saying nothing more once the line has gone', async () => {
    const spy = stubGraphql(ok);
    const { rerender } = render(page(<Banner />));
    await screen.findByText('Saved to the log');
    rerender(page(<Banner result={[players[0], { ...players[1], score: 50 }]} />));
    await waitForHook(() => expect(logged(spy)).toEqual(['LogPlay', 'EditPlay']));
    const [first, second] = operations(spy).map((o) => o.variables.play as LoggedPlay);
    expect(second).toEqual({
      id: first.id,
      part: '',
      playedOn: first.playedOn,
      players: [players[0], { ...players[1], score: 50 }],
    });
  });

  it('saves the same result once, after the banner comes back, and a new play after New game', async () => {
    const spy = stubGraphql(ok);
    const { unmount } = render(page(<Banner />));
    await screen.findByText('Saved to the log');
    unmount();
    render(page(<Banner />));
    expect(logged(spy)).toEqual(['LogPlay']);
    expect(screen.queryByText('Saved to the log')).not.toBeInTheDocument();
    const { result } = renderHook(() => useNewPlay(), {
      wrapper: ({ children }) => (
        <PadGameContext.Provider value={{ gameId: 'azul', part: '', logs: true }}>{children}</PadGameContext.Provider>
      ),
    });
    result.current();
    render(page(<Banner />));
    await waitForHook(() => expect(logged(spy)).toEqual(['LogPlay', 'LogPlay']));
    const [a, b] = operations(spy).map((o) => (o.variables.play as LoggedPlay).id);
    expect(a).not.toBe(b);
  });

  it('takes the play off the log with Undo, and keeps it off', async () => {
    const spy = stubGraphql(ok);
    const { unmount } = render(page(<Banner />));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo saving to the log' }));
    expect(await screen.findByText('Taken off the log')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Taken off the log$/);
    expect(logged(spy)).toEqual(['LogPlay', 'DeletePlay']);
    unmount();
    render(page(<Banner result={[players[0], { ...players[1], score: 50 }]} />));
    expect(logged(spy)).toEqual(['LogPlay', 'DeletePlay']);
  });

  it('says a play kept on the phone sends when online, a failure with Try again, and a lapsed sign-in', async () => {
    online = false;
    stubGraphql({
      LogPlay: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const { unmount } = render(page(<Banner />));
    expect(await screen.findByText('Saved on this phone, sends when online')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Saved on this phone, sends when online$/);
    expect(line()?.querySelector('svg')).not.toBeNull();
    unmount();
    localStorage.clear();

    online = true;
    stubGraphql({ LogPlay: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    const again = render(page(<Banner />));
    expect(await screen.findByText('Couldn’t save')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Couldn’t saveTry again$/);
    stubGraphql(ok);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saved to the log')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Saved to the logUndo$/);
    expect(line()?.querySelector('svg')).not.toBeNull();
    again.unmount();
    localStorage.clear();

    stubGraphql({ LogPlay: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    render(page(<Banner />));
    expect(await screen.findByText('Sign in again to save it')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Sign in again to save itSign in$/);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
  });

  it('leaves no timer behind once the line is gone from the page', async () => {
    vi.useFakeTimers();
    stubGraphql(ok);
    const { unmount } = render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fades on time though the play is edited while the line shows', async () => {
    vi.useFakeTimers();
    const spy = stubGraphql(ok);
    const { rerender } = render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    rerender(page(<Banner result={[players[0], { ...players[1], score: 50 }]} />));
    // Saved all the while the edit is out: the line doesn't blink.
    expect(screen.getByText('Saved to the log')).toBeInTheDocument();
    await soon(() => expect(logged(spy)).toEqual(['LogPlay', 'EditPlay']));
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS + 300);
    });
    expect(screen.queryByText('Saved to the log')).not.toBeInTheDocument();
  });

  it('keeps a failure’s line up, and says saved again once Try again gets it in after the line had gone', async () => {
    vi.useFakeTimers();
    stubGraphql(ok);
    const { rerender } = render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS + 300);
    });
    expect(line()).toBeNull();
    stubGraphql({ EditPlay: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    rerender(page(<Banner result={[players[0], { ...players[1], score: 50 }]} />));
    await soon(() => expect(screen.getByText('Couldn’t save')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS + 300);
    });
    expect(screen.getByText('Couldn’t save')).toBeInTheDocument();
    stubGraphql(ok);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    expect(line()).not.toHaveClass('opacity-0');
    expect(document.activeElement).toHaveAttribute('data-focus-target', 'play-line');
  });

  it('says saved again when a failed edit goes later by itself, after the first line had gone', async () => {
    vi.useFakeTimers();
    stubGraphql(ok);
    const { rerender } = render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS + 300);
    });
    stubGraphql({ EditPlay: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    rerender(page(<Banner result={[players[0], { ...players[1], score: 50 }]} />));
    await soon(() => expect(screen.getByText('Couldn’t save')).toBeInTheDocument());
    stubGraphql(ok);
    act(() => void window.dispatchEvent(new Event('online')));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
  });

  it('hands focus to the line after Undo, and holds it there until focus leaves', async () => {
    vi.useFakeTimers();
    stubGraphql(ok);
    render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo saving to the log' }));
    await soon(() => expect(screen.getByText('Taken off the log')).toBeInTheDocument());
    const held = document.activeElement;
    expect(held).toHaveAttribute('data-focus-target', 'play-line');
    // Focus is only handed to it: Tab never stops there.
    expect(held).toHaveAttribute('tabindex', '-1');
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS * 3);
    });
    expect(line()).not.toHaveClass('opacity-0');
    // Its own few seconds once focus moves on.
    act(() => (held as HTMLElement).blur());
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(line()).not.toHaveClass('opacity-0');
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS);
    });
    expect(line()).toBeNull();
    // The line stays in the page, empty, so focus handed to it has somewhere to be.
    expect(held).toBeInTheDocument();
  });

  it('holds the saved line while its Undo has focus, and brings it back when focus returns', async () => {
    vi.useFakeTimers();
    stubGraphql(ok);
    render(page(<Banner />));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    const undo = screen.getByRole('button', { name: 'Undo saving to the log' });
    act(() => undo.focus());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS * 2);
    });
    expect(line()).not.toHaveClass('opacity-0');
    // From the button to the line itself is still inside it.
    act(() => (document.querySelector('[data-focus-target="play-line"]') as HTMLElement).focus());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS * 2);
    });
    expect(line()).not.toHaveClass('opacity-0');
    act(() => (document.activeElement as HTMLElement).blur());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS + 300);
    });
    expect(line()).toBeNull();
    act(() => (document.querySelector('[data-focus-target="play-line"]') as HTMLElement).focus());
    expect(screen.getByText('Saved to the log')).toBeInTheDocument();
  });

  it('says nothing while the save is on its way', async () => {
    let answer: (r: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    render(page(<Banner />));
    expect(line()).toBeNull();
    await act(() => Promise.resolve(answer(Response.json({ data: { logPlay: { id: 'a' } } }))));
    expect(await screen.findByText('Saved to the log')).toBeInTheDocument();
  });

  it('gives the saved line its full few seconds after a slow save', async () => {
    vi.useFakeTimers();
    let answer: (r: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    render(page(<Banner />));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    await act(() => Promise.resolve(answer(Response.json({ data: { logPlay: { id: 'a' } } }))));
    await soon(() => expect(screen.getByText('Saved to the log')).toBeInTheDocument());
    act(() => {
      vi.advanceTimersByTime(SAVED_LINE_MS - 500);
    });
    expect(line()).not.toHaveClass('opacity-0');
  });

  it('says nothing, and sends nothing, for a play taken off on an earlier visit', () => {
    localStorage.setItem(
      'gameroom:plays:current:azul/',
      JSON.stringify({ id: 'a', playedOn: '2026-12-19', sent: '[]', undone: true }),
    );
    const spy = stubGraphql(ok);
    render(page(<Banner />));
    expect(document.querySelector('[class*="transition-none"]')).toBeNull();
    expect(operations(spy)).toEqual([]);
  });

  it('words a waiting Undo as one', async () => {
    const spy = stubGraphql(ok);
    render(page(<Banner />));
    await screen.findByText('Saved to the log');
    online = false;
    stubGraphql({
      DeletePlay: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo saving to the log' }));
    expect(await screen.findByText('Undone on this phone, sends when online')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Undone on this phone, sends when online$/);
    online = true;
    stubGraphql({ DeletePlay: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('Couldn’t take it off')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Couldn’t take it offTry again$/);
    stubGraphql({ DeletePlay: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Sign in again to take it off')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Sign in again to take it offSign in$/);
    expect(logged(spy)).toEqual(['LogPlay']);
  });

  it('says when the server won’t take the play for a reason other than its game', async () => {
    stubGraphql({ LogPlay: () => gqlError('That play breaks a rule.', 'INVALID_PLAY', 400) });
    render(page(<Banner />));
    expect(await screen.findByText('Not saved: the log can’t take this result')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Not saved: the log can’t take this result$/);
  });

  it('forgets the play on New game before the session says she’s the owner, so the next result is a new play', async () => {
    const spy = stubGraphql(ok);
    const { unmount } = render(page(<Banner />));
    await screen.findByText('Saved to the log');
    unmount();
    const { result } = renderHook(() => useNewPlay(), {
      wrapper: ({ children }) => (
        <PadGameContext.Provider value={{ gameId: 'azul', part: '', logs: false }}>{children}</PadGameContext.Provider>
      ),
    });
    result.current();
    render(page(<Banner logs={false} />));
    expect(screen.queryByText('Saved to the log')).not.toBeInTheDocument();
    expect(logged(spy)).toEqual(['LogPlay']);
    cleanup();
    render(page(<Banner />));
    await waitForHook(() => expect(logged(spy)).toEqual(['LogPlay', 'LogPlay']));
  });

  it('says when the server won’t take the play', async () => {
    stubGraphql({ LogPlay: () => gqlError('nope', 'NOT_IN_COLLECTION', 409) });
    render(page(<Banner />));
    expect(await screen.findByText('Not saved: the game isn’t in the collection now')).toBeInTheDocument();
    expect(line()).toHaveTextContent(/^Not saved: the game isn’t in the collection now$/);
  });

  it('logs a blank name by its seat, and a long one cut to a pad’s 24', async () => {
    const spy = stubGraphql(ok);
    render(
      page(
        <Banner
          result={[
            { name: '  ', score: 1, won: true },
            { ...players[1], name: ` ${'x'.repeat(30)}` },
            { name: `${'y'.repeat(23)} z`, score: 0, won: false },
          ]}
        />,
      ),
    );
    await screen.findByText('Saved to the log');
    expect((operations(spy)[0].variables.play as LoggedPlay).players.map((p) => p.name)).toEqual([
      'Player 1',
      'x'.repeat(24),
      'y'.repeat(23),
    ]);
  });

  it('saves nothing, and draws no line, where the pad’s results aren’t kept', () => {
    const spy = stubGraphql(ok);
    render(page(<Banner pad={false} />));
    expect(screen.getByRole('status')).toHaveTextContent('Jess wins.61 points');
    expect(operations(spy)).toEqual([]);
    renderHook(() => useNewPlay()).result.current();
  });
});
