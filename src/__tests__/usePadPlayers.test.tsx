import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ItemFilterContext, type ItemFilter } from '../context/filterContextValue';
import { usePadPlayers } from '../hooks/usePadPlayers';

const seats = { min: 2, max: 5 };
const KEY = 'gameroom:setup:azul:players';
const withFilter = (players: number) => {
  const value = { players, duration: null, exactMins: null, lit: new Set() } as unknown as ItemFilter;
  return ({ children }: { children: ReactNode }) => (
    <ItemFilterContext.Provider value={value}>{children}</ItemFilterContext.Provider>
  );
};

beforeEach(() => localStorage.clear());

describe('usePadPlayers', () => {
  it('is the pad’s fewest with nothing known', () => {
    expect(renderHook(() => usePadPlayers('azul', seats)).result.current).toBe(2);
  });
  it('is the count the setup card last used', () => {
    localStorage.setItem(KEY, '4');
    expect(renderHook(() => usePadPlayers('azul', seats)).result.current).toBe(4);
  });
  it('is the player filter’s count first, where one is set', () => {
    localStorage.setItem(KEY, '4');
    expect(renderHook(() => usePadPlayers('azul', seats), { wrapper: withFilter(3) }).result.current).toBe(3);
  });
  it('falls back to the saved count while the filter has none', () => {
    localStorage.setItem(KEY, '4');
    expect(renderHook(() => usePadPlayers('azul', seats), { wrapper: withFilter(0) }).result.current).toBe(4);
  });
  it('keeps the count within the pad’s seats', () => {
    localStorage.setItem(KEY, '9');
    expect(renderHook(() => usePadPlayers('azul', seats)).result.current).toBe(5);
    localStorage.setItem(KEY, '1');
    expect(renderHook(() => usePadPlayers('azul', seats)).result.current).toBe(2);
  });
  it('ignores a saved count it can not read', () => {
    for (const bad of ['x', '"3"', '2.5', 'null'].map((b) => b)) {
      localStorage.setItem(KEY, bad);
      expect(renderHook(() => usePadPlayers('azul', seats)).result.current).toBe(2);
    }
  });
});
