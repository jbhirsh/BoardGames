import { vi } from 'vitest';

type Answer = boolean | ((query: string) => boolean);

/**
 * Fakes matchMedia, answering by `answer`. `set` changes it and notifies
 * listeners. vi.unstubAllGlobals() undoes it.
 */
export function stubMatchMedia(answer: Answer) {
  let matches = typeof answer === 'function' ? answer : () => answer;
  const listeners = new Set<() => void>();
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return matches(query);
    },
    addEventListener: (_type: string, fn: () => void) => {
      listeners.add(fn);
    },
    removeEventListener: (_type: string, fn: () => void) => {
      listeners.delete(fn);
    },
  }));
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    listeners,
    set(next: Answer) {
      matches = typeof next === 'function' ? next : () => next;
      listeners.forEach((fn) => fn());
    },
  };
}
