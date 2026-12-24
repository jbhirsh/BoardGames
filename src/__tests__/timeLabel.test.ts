import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { timeLabel } from '../utils/timeLabel';
import { timeLabel as apiTimeLabel } from '../../api/_lib/timeLabel';

describe('timeLabel', () => {
  it('says minutes under an hour and hours from an hour up', () => {
    expect(timeLabel(0, 45)).toBe('45 min');
    expect(timeLabel(0, 59)).toBe('59 min');
    expect(timeLabel(0, 60)).toBe('1 hr');
    expect(timeLabel(0, 90)).toBe('1.5 hrs');
    expect(timeLabel(0, 120)).toBe('2 hrs');
    expect(timeLabel(0, 75)).toBe('75 min');
    expect(timeLabel(0, 200)).toBe('200 min');
  });

  it('keeps a range in minutes when it starts under an hour, else in hours', () => {
    expect(timeLabel(30, 45)).toBe('30–45 min');
    expect(timeLabel(30, 90)).toBe('30–90 min');
    expect(timeLabel(45, 75)).toBe('45–75 min');
    expect(timeLabel(60, 75)).toBe('60–75 min');
    expect(timeLabel(45, 120)).toBe('45–120 min');
    expect(timeLabel(60, 120)).toBe('1–2 hrs');
    expect(timeLabel(90, 150)).toBe('1.5–2.5 hrs');
    expect(timeLabel(60, 480)).toBe('1–8 hrs');
  });

  it('says the same for the API', () => {
    expect(apiTimeLabel(45, 120)).toBe('45–120 min');
    expect(apiTimeLabel(60, 120)).toBe('1–2 hrs');
  });

  it('says nothing for an unknown time, and a range that is not one is a single time', () => {
    expect(timeLabel(0, 0)).toBe('');
    expect(timeLabel(30, 0)).toBe('');
    expect(timeLabel(45, 45)).toBe('45 min');
    expect(timeLabel(90, 60)).toBe('1 hr');
  });

  it('is said the same way by the API and the app, for any times', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -5, max: 700 }), fc.integer({ min: -5, max: 700 }), (from, mins) => {
        expect(apiTimeLabel(from, mins)).toBe(timeLabel(from, mins));
      }),
    );
  });
});
