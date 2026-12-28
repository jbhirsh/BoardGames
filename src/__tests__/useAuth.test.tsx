import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { OWNER_KEY, SESSION_CHANGED, useAuthState, wasOwner } from '../hooks/useAuth';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';
import { waitForHook } from './helpers/waitForHook';

const session = (admin: boolean) => () => ({ session: { admin } });

describe('useAuthState', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('reads the session once and reports what it says', async () => {
    const spy = stubGraphql({ Session: session(true) });
    const { result } = renderHook(() => useAuthState());
    expect(result.current.loaded).toBe(false);
    await waitForHook(() => expect(result.current.loaded).toBe(true));
    expect(result.current.admin).toBe(true);
    expect(operations(spy).map((o) => o.operationName)).toEqual(['Session']);
    expect(spy.mock.calls[0][1]?.signal).toEqual(expect.any(AbortSignal));

    stubGraphql({ Session: session(false) });
    const { result: out } = renderHook(() => useAuthState());
    await waitForHook(() => expect(out.current.loaded).toBe(true));
    expect(out.current.admin).toBe(false);
  });

  it('treats a failed check as signed out', async () => {
    stubGraphql({ Session: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    const { result } = renderHook(() => useAuthState());
    await waitForHook(() => expect(result.current.loaded).toBe(true));
    expect(result.current.admin).toBe(false);
  });

  it('ignores a check that answers after the page has gone', async () => {
    let answer: (response: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    const { result, unmount } = renderHook(() => useAuthState());
    unmount();
    answer(Response.json({ data: { session: { admin: true } } }));
    await Promise.resolve();
    expect(result.current).toMatchObject({ admin: false, loaded: false });
  });

  it('asks again on refresh, as a session changed on the page', async () => {
    let admin = false;
    const spy = stubGraphql({ Session: () => ({ session: { admin } }) });
    const { result } = renderHook(() => useAuthState());
    await waitForHook(() => expect(result.current.loaded).toBe(true));
    expect(result.current.admin).toBe(false);
    admin = true;
    await act(() => result.current.refresh());
    expect(result.current.admin).toBe(true);
    expect(operations(spy).map((o) => o.operationName)).toEqual(['Session', 'Session']);

    // No answer (offline): the owner stays the owner, as the last answer said.
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.refresh());
    expect(result.current).toMatchObject({ admin: true, loaded: true });
  });

  it('asks again when told the session changed, and says it heard, until the page goes', async () => {
    let admin = false;
    const spy = stubGraphql({ Session: () => ({ session: { admin } }) });
    const { result, unmount } = renderHook(() => useAuthState({ remembered: true }));
    const tell = () => window.dispatchEvent(new Event(SESSION_CHANGED, { cancelable: true }));
    admin = true;
    let unheard = true;
    act(() => {
      unheard = tell();
    });
    expect(unheard).toBe(false);
    await waitForHook(() => expect(result.current.admin).toBe(true));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['Session']);

    unmount();
    expect(tell()).toBe(true);
    expect(operations(spy)).toHaveLength(1);
  });

  it('remembers the owner from each answer, and only an answer clears it', async () => {
    stubGraphql({ Session: session(true) });
    const { result } = renderHook(() => useAuthState());
    await waitForHook(() => expect(result.current.loaded).toBe(true));
    expect([wasOwner(), localStorage.getItem(OWNER_KEY)]).toEqual([true, '1']);

    stubGraphql({ Session: () => gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500) });
    await act(() => result.current.refresh());
    expect([result.current.admin, wasOwner()]).toEqual([false, true]);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.refresh());
    expect(result.current.admin).toBe(true);

    stubGraphql({ Session: session(false) });
    await act(() => result.current.refresh());
    expect([result.current.admin, wasOwner()]).toEqual([false, false]);
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.refresh());
    expect(result.current.admin).toBe(false);
  });

  it('asks nothing when remembered and this browser was never the owner’s', () => {
    const spy = stubGraphql({ Session: session(true) });
    const { result } = renderHook(() => useAuthState({ remembered: true }));
    expect(result.current).toMatchObject({ admin: false, loaded: true });
    expect(operations(spy)).toEqual([]);
  });

  it('asks when remembered in a browser that was the owner’s', async () => {
    localStorage.setItem(OWNER_KEY, '1');
    const spy = stubGraphql({ Session: session(true) });
    const { result } = renderHook(() => useAuthState({ remembered: true }));
    expect(result.current.loaded).toBe(false);
    await waitForHook(() => expect(result.current).toMatchObject({ admin: true, loaded: true }));
    expect(operations(spy).map((o) => o.operationName)).toEqual(['Session']);
  });
});
