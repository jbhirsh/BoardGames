import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** Fake timers for a spin, which runs on timeouts, animation frames and performance.now. */
export function fakeSpinClock(): void {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  });
}

/** Runs `ms` of a spin. */
export const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

/**
 * Stops frames being drawn, which takes most of a long spin's time in jsdom. The wheel still
 * lands, on a timer. Call it after fakeSpinClock.
 */
export function skipFrames(): void {
  vi.stubGlobal('requestAnimationFrame', () => 0);
}

/**
 * Draws a frame each `every` ms, not each 16, for a test that needs only some.
 * Call it after fakeSpinClock.
 */
export function slowFrames(every = 100): void {
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => setTimeout(draw, every));
  vi.stubGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
}
