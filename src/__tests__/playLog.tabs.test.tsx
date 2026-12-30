import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayLogProvider, QUEUE_KEY } from '../context/PlayLogContext';
import { usePlayLog } from '../context/usePlayLog';
import type { LoggedPlay } from '../utils/playQueue';
import { operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';
import { waitForHook } from './helpers/waitForHook';

// Two open tabs share one queue (#627): neither loses a play, brings one back, or sends one twice.

const play = (id: string, score = 61): LoggedPlay => ({
  id,
  gameId: 'azul',
  part: '',
  playedOn: '2026-12-19',
  players: [{ name: 'Jess', score, won: true }],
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
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <PlayLogProvider>{children}</PlayLogProvider>
  </MemoryRouter>
);
/** One open tab: its own provider over the storage they share. */
const tab = () => renderHook(() => usePlayLog(), { wrapper }).result;
const queued = () =>
  (JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as { kind: string; id?: string; play?: LoggedPlay }[]).map(
    (q) => `${q.kind} ${q.id ?? q.play!.id}`,
  );
/** The browser tells a tab of another's write; jsdom has one window, so the test does. */
const tell = (key: string) =>
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) })));

const offline = () => {
  online = false;
  return stubGraphql({
    LogPlay: () => {
      throw new TypeError('Failed to fetch');
    },
    DeletePlay: () => {
      throw new TypeError('Failed to fetch');
    },
  });
};

/** Web Locks as the browser keeps them: one holder of a name at a time, in the order asked. */
function stubLocks() {
  let last: Promise<unknown> = Promise.resolve();
  const request = (_name: string, run: () => Promise<unknown>) => {
    const next = last.then(run);
    last = next.catch(() => {});
    return next;
  };
  vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: { request } } }) as Navigator);
}

describe('two tabs', () => {
  it('keeps both tabs’ plays in the queue', async () => {
    offline();
    const one = tab();
    const two = tab();
    act(() => one.current.log(play('a')));
    act(() => two.current.log(play('b')));
    await waitForHook(() => expect(two.current.status('b')).toBe('queued'));
    expect(queued()).toEqual(['log a', 'log b']);
  });

  it('shows what another tab queued', () => {
    offline();
    const one = tab();
    localStorage.setItem(QUEUE_KEY, JSON.stringify([{ kind: 'log', play: play('a') }]));
    tell(QUEUE_KEY);
    expect([one.current.waiting, one.current.status('a')]).toEqual([1, 'queued']);
  });

  it('keeps a play storage has no room for when another tab writes', async () => {
    offline();
    const one = tab();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    act(() => one.current.log(play('a')));
    await waitForHook(() => expect(one.current.status('a')).toBe('queued'));
    tell(QUEUE_KEY);
    expect(one.current.waiting).toBe(1);
  });

  it('does not bring back a play another tab deleted before its save went', async () => {
    offline();
    const one = tab();
    const two = tab();
    act(() => one.current.log(play('a')));
    await waitForHook(() => expect(one.current.status('a')).toBe('queued'));
    act(() => two.current.remove('a'));
    online = true;
    const spy = stubGraphql(ok);
    await act(() => Promise.resolve(one.current.retry()));
    expect(queued()).toEqual([]);
    expect(operations(spy).map((o) => o.operationName)).not.toContain('LogPlay');
  });

  it('takes an edit of a play whose queued delete was cleared at sign-out', async () => {
    offline();
    const one = tab();
    act(() => one.current.remove('a'));
    await waitForHook(() => expect(one.current.status('a')).toBe('queued'));
    act(() => one.current.clear());
    online = true;
    const spy = stubGraphql(ok);
    act(() => one.current.edit(play('a', 70)));
    await waitForHook(() => expect(one.current.status('a')).toBe('saved'));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['EditPlay']);
  });

  it('ignores an edit of a play another tab deleted', async () => {
    const spy = stubGraphql(ok);
    const one = tab();
    const two = tab();
    act(() => one.current.remove('a'));
    await waitForHook(() => expect(one.current.status('a')).toBe('undone'));
    await act(() => Promise.resolve(two.current.edit(play('a'))));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['DeletePlay']);
    expect(two.current.status('a')).toBe('undone');
  });

  it('sends a play once, one tab at a time, and tells the other how it ended', async () => {
    stubLocks();
    const spy = stubGraphql(ok);
    const one = tab();
    const two = tab();
    const told: StorageEvent[] = [];
    const set = vi.spyOn(Storage.prototype, 'setItem');
    await act(() => {
      one.current.log(play('a'));
      two.current.retry();

      return Promise.resolve();
    });
    await waitForHook(() => expect(one.current.status('a')).toBe('saved'));
    expect(operations(spy)).toHaveLength(1);
    const ended = set.mock.calls.find(([key]) => key === 'gameroom:plays:ended')!;
    told.push(new StorageEvent('storage', { key: ended[0], newValue: ended[1] }));
    act(() => void window.dispatchEvent(told[0]));
    expect(two.current.status('a')).toBe('saved');
  });

  it('tells the tab that queued a save when another tab takes it back', async () => {
    offline();
    const one = tab();
    const two = tab();
    act(() => one.current.log(play('a')));
    await waitForHook(() => expect(one.current.status('a')).toBe('queued'));
    const set = vi.spyOn(Storage.prototype, 'setItem');
    act(() => two.current.remove('a'));
    const ended = set.mock.calls.find(([key]) => key === 'gameroom:plays:ended')!;
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: ended[0], newValue: ended[1] })));
    expect(one.current.status('a')).toBe('undone');
  });

  it('keeps a delete behind a save another tab is sending', async () => {
    stubLocks();
    let answer: (r: Response) => void = () => {};
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      const { operationName } = JSON.parse(init?.body as string) as { operationName: string };
      if (operationName === 'DeletePlay') return Promise.resolve(Response.json({ data: { deletePlay: true } }));
      return new Promise<Response>((resolve) => (answer = resolve));
    });
    const one = tab();
    const two = tab();
    await act(() => Promise.resolve(one.current.log(play('a'))));
    act(() => two.current.remove('a'));
    expect(queued()).toEqual(['log a', 'delete a']);
    await act(() => Promise.resolve(answer(Response.json({ data: { logPlay: { id: 'a' } } }))));
    await waitForHook(() => expect(queued()).toEqual([]));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['LogPlay', 'DeletePlay']);
  });
});
