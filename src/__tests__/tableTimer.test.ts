import { describe, it, expect } from 'vitest';
import {
  announces,
  clampLength,
  clock,
  fractionLeft,
  idle,
  leftMs,
  pause,
  readTimer,
  reset,
  secondsLeft,
  start,
  tick,
} from '../utils/tableTimer';

// The table timer's state (utils/tableTimer.ts): a clock is always passed in.

describe('the table timer', () => {
  it('starts from the full length and ends at the moment it stored', () => {
    const running = start(idle(60), 1_000);
    expect(running).toEqual({ status: 'running', length: 60, endsAt: 61_000 });
    expect(secondsLeft(running, 1_000)).toBe(60);
    expect(secondsLeft(running, 31_000)).toBe(30);
    expect(tick(running, 60_999)).toBe(running);
    expect(tick(running, 61_000)).toEqual({ status: 'done', length: 60 });
  });

  it('shows time left rounded up, so 0:00 means the time is up', () => {
    const running = start(idle(60), 0);
    expect(secondsLeft(running, 59_001)).toBe(1);
    expect(secondsLeft(running, 60_000)).toBe(0);
  });

  it('pauses where it is and resumes from there, whenever it is resumed', () => {
    const paused = pause(start(idle(60), 0), 20_000);
    expect(paused).toEqual({ status: 'paused', length: 60, leftMs: 40_000 });
    expect(leftMs(paused, 999_999)).toBe(40_000);
    expect(start(paused, 500_000)).toEqual({ status: 'running', length: 60, endsAt: 540_000 });
  });

  it('leaves a state alone when the action does not apply to it', () => {
    const done = { status: 'done', length: 60 } as const;
    expect(start(done, 0)).toBe(done);
    expect(pause(idle(60), 0)).toEqual(idle(60));
    const running = start(idle(60), 0);
    expect(start(running, 5_000)).toBe(running);
    expect(tick(idle(60), 99_999)).toEqual(idle(60));
  });

  it('resets to the full length, not running, from any state', () => {
    expect(reset(start(idle(45), 0))).toEqual(idle(45));
    expect(reset({ status: 'done', length: 45 })).toEqual(idle(45));
  });

  it('keeps the length to the shortest and longest turn, in steps of 5', () => {
    expect(clampLength(1)).toBe(5);
    expect(clampLength(62)).toBe(60);
    expect(clampLength(10_000)).toBe(600);
    expect(idle(0).length).toBe(5);
  });

  it('draws the share left for the dial', () => {
    const running = start(idle(60), 0);
    expect(fractionLeft(running, 15_000)).toBe(0.75);
    expect(fractionLeft({ status: 'done', length: 60 }, 0)).toBe(0);
  });

  it('writes the clock as minutes and seconds', () => {
    expect(clock(65)).toBe('1:05');
    expect(clock(42)).toBe('0:42');
    expect(clock(0)).toBe('0:00');
    expect(clock(-3)).toBe('0:00');
  });

  it('tells a screen reader every 15 seconds, then 10, 5, 4, 3, 2 and 1, and not at 0', () => {
    const told = Array.from({ length: 61 }, (_, i) => 60 - i).filter(announces);
    expect(told).toEqual([60, 45, 30, 15, 10, 5, 4, 3, 2, 1]);
    expect(announces(0)).toBe(false);
  });
});

describe('a timer read back from storage', () => {
  it('returns every state it can write', () => {
    for (const timer of [
      idle(60),
      start(idle(60), 5),
      pause(start(idle(60), 5), 9),
      { status: 'done', length: 60 } as const,
    ])
      expect(readTimer(JSON.parse(JSON.stringify(timer)))).toEqual(timer);
  });

  it('drops anything that is not a timer', () => {
    for (const bad of [
      null,
      7,
      'idle',
      {},
      { status: 'idle' },
      { status: 'idle', length: 3 },
      { status: 'idle', length: 5000 },
      { status: 'idle', length: 60.5 },
      { status: 'running', length: 60 },
      { status: 'running', length: 60, endsAt: 'soon' },
      { status: 'paused', length: 60, leftMs: -1 },
      { status: 'paused', length: 60, leftMs: 61_000 },
      { status: 'sleeping', length: 60 },
    ])
      expect(readTimer(bad)).toBeNull();
  });
});
