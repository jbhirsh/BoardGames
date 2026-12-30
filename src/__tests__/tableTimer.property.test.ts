// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  MAX_LENGTH,
  MIN_LENGTH,
  idle,
  leftMs,
  pause,
  readTimer,
  start,
  tick,
  type TimerState,
} from '../utils/tableTimer';

// The table timer (utils/tableTimer.ts) over any length, moment and order of taps.

const length = fc.integer({ min: MIN_LENGTH, max: MAX_LENGTH });
const moment = fc.integer({ min: 0, max: 2_000_000_000_000 });
const action = fc.constantFrom('start', 'pause', 'tick');

function apply(timer: TimerState, what: string, now: number): TimerState {
  return what === 'start' ? start(timer, now) : what === 'pause' ? pause(timer, now) : tick(timer, now);
}

describe('the table timer, for any taps at any moments', () => {
  it('has time left between none and the whole turn', async () => {
    await fc.assert(
      fc.property(length, fc.array(fc.tuple(action, fc.nat(100_000)), { maxLength: 30 }), moment, (len, taps, t0) => {
        let timer: TimerState = idle(len);
        let now = t0;
        for (const [what, after] of taps) {
          now += after;
          timer = apply(timer, what, now);
          const left = leftMs(timer, now);
          expect(left).toBeGreaterThanOrEqual(0);
          expect(left).toBeLessThanOrEqual(timer.length * 1000);
        }
      }),
    );
  });

  it('loses no time to a pause: what was left comes back on resume', async () => {
    await fc.assert(
      fc.property(length, moment, fc.nat(100_000), fc.nat(1_000_000), (len, t0, run, away) => {
        const started = start(idle(len), t0);
        const paused = pause(started, t0 + run);
        if (paused.status !== 'paused') return;
        const resumed = start(paused, t0 + run + away);
        expect(leftMs(resumed, t0 + run + away)).toBe(leftMs(paused, t0 + run + away));
      }),
    );
  });

  it('resumes the same end after a reload: what is stored reads back as the same timer', async () => {
    await fc.assert(
      fc.property(length, moment, fc.nat(100_000), (len, t0, run) => {
        for (const timer of [
          start(idle(len), t0),
          pause(start(idle(len), t0), t0 + run),
          tick(start(idle(len), t0), t0 + len * 1000),
        ]) {
          expect(readTimer(JSON.parse(JSON.stringify(timer)))).toEqual(timer);
        }
      }),
    );
  });

  it('never throws on a stored value, and reads only timers in range', async () => {
    await fc.assert(
      fc.property(fc.anything(), (stored) => {
        const read = () => readTimer(stored);
        expect(read).not.toThrow();
        const timer = read();
        if (timer) {
          expect(timer.length).toBeGreaterThanOrEqual(MIN_LENGTH);
          expect(timer.length).toBeLessThanOrEqual(MAX_LENGTH);
        }
      }),
    );
  });
});
