// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseArrives } from '../../api/_lib/arrives';
import { ApiError } from '../../api/_resolvers/errors';

const refusal = (v: unknown) => {
  try {
    parseArrives(v);
  } catch (e) {
    return e;
  }
  return null;
};

describe('parseArrives', () => {
  it('reads nothing, null and blank text as no date', () => {
    expect(parseArrives(undefined)).toBeNull();
    expect(parseArrives(null)).toBeNull();
    expect(parseArrives('')).toBeNull();
    expect(parseArrives('  \t ')).toBeNull();
  });

  it('keeps a real day, trimmed', () => {
    expect(parseArrives('2026-12-24')).toBe('2026-12-24');
    expect(parseArrives('  2026-12-24 ')).toBe('2026-12-24');
    expect(parseArrives('2028-02-29')).toBe('2028-02-29');
    expect(parseArrives('2026-01-31')).toBe('2026-01-31');
  });

  it('refuses anything that is not text with a 400', () => {
    for (const v of [20261224, true, {}, ['2026-12-24']]) {
      const e = refusal(v);
      expect(e).toBeInstanceOf(ApiError);
      expect(e).toMatchObject({ message: 'the arrival date is text' });
    }
  });

  it('refuses text that is not a whole ISO day, with a 400', () => {
    for (const v of [
      'December 2',
      '2026-12-24x',
      'x2026-12-24',
      '2026-12-24\n2026-12-25',
      '26-12-24',
      '2026-1-24',
      '2026-12-2',
    ]) {
      const e = refusal(v);
      expect(e).toBeInstanceOf(ApiError);
      expect(e).toMatchObject({ message: 'the arrival date is a day, as 2026-12-24' });
    }
  });

  it('refuses a year before 100, which Date.UTC would read as 19xx', () => {
    expect(refusal('0050-06-15')).toBeInstanceOf(ApiError);
    expect(refusal('0099-12-31')).toBeInstanceOf(ApiError);
  });

  it('refuses a day the calendar does not have, whichever part is off', () => {
    for (const v of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-12-32', '2026-12-00']) {
      expect(refusal(v)).toBeInstanceOf(ApiError);
    }
  });
});
