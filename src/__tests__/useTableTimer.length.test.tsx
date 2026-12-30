import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTableTimer } from '../hooks/useTableTimer';

// A saved timer follows its setup card's turn length when the card is corrected (#422).

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const open = (length: number) =>
  renderHook(({ seconds }) => useTableTimer('t', seconds, () => {}), { initialProps: { seconds: length } });
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe('a corrected turn length', () => {
  it('reaches a timer saved on an earlier visit', () => {
    open(60).unmount();
    expect(open(90).result.current.timer).toMatchObject({ status: 'idle', length: 90 });
  });

  it('reaches a timer saved before lengths were tracked', () => {
    localStorage.setItem('t', JSON.stringify({ status: 'idle', length: 60 }));
    expect(open(90).result.current.timer.length).toBe(90);
  });

  it('reaches an open timer when the card arrives corrected', () => {
    const view = open(60);
    view.rerender({ seconds: 90 });
    expect(view.result.current.timer.length).toBe(90);
  });

  it('keeps a length chosen in the settings while the card says the same', () => {
    const first = open(60);
    act(() => first.result.current.setLength(45));
    first.unmount();
    expect(open(60).result.current.timer.length).toBe(45);
  });

  it('lets a turn in progress finish, then takes the new length on Reset', () => {
    const first = open(60);
    act(() => first.result.current.start());
    first.unmount();
    const view = open(90);
    expect(view.result.current.timer).toMatchObject({ status: 'running', length: 60 });
    act(() => view.result.current.pause());
    expect(view.result.current.timer).toMatchObject({ status: 'paused', length: 60 });
    act(() => view.result.current.start());
    advance(60_100);
    expect(view.result.current.timer.status).toBe('done');
    act(() => view.result.current.reset());
    expect(view.result.current.timer).toMatchObject({ status: 'idle', length: 90 });
  });
});
