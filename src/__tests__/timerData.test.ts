// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { COLLECTION } from './helpers/collection';
import { FIRST_PLAYER_RULES, firstPlayerRule } from '../data/firstPlayerRules';
import { TIMER_PRESETS, timerPreset } from '../data/timers';
import { MAX_LENGTH, MIN_LENGTH, clampLength } from '../utils/tableTimer';

// What the rulebooks say (data/timers.ts, data/firstPlayerRules.ts): each
// entry is for a game on the shelf, in range, with its source cited.

const slugs = new Set(COLLECTION.map((g) => g.slug));

describe('the timer presets', () => {
  it.each(Object.entries(TIMER_PRESETS))('%s has a length the timer can hold, and a source', (slug, preset) => {
    expect(slugs.has(slug)).toBe(true);
    expect(preset.seconds).toBeGreaterThanOrEqual(MIN_LENGTH);
    expect(preset.seconds).toBeLessThanOrEqual(MAX_LENGTH);
    expect(clampLength(preset.seconds)).toBe(preset.seconds);
    expect(preset.source.length).toBeGreaterThan(10);
  });

  it('gives nothing for a game with no entry, or a name from the prototype', () => {
    expect(timerPreset('catan')).toBeUndefined();
    expect(timerPreset('constructor')).toBeUndefined();
    expect(timerPreset('__proto__')).toBeUndefined();
  });
});

describe('the first-player rules', () => {
  it.each(Object.entries(FIRST_PLAYER_RULES))('%s cites a page', (slug, rule) => {
    expect(slugs.has(slug)).toBe(true);
    expect(Number.isInteger(rule.page) && rule.page >= 1).toBe(true);
    expect(rule.rule.length).toBeGreaterThan(10);
  });

  it('gives nothing for a game with no entry, or a name from the prototype', () => {
    expect(firstPlayerRule('catan')).toBeUndefined();
    expect(firstPlayerRule('toString')).toBeUndefined();
  });
});
