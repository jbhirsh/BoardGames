// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BAND_SHARE, bandColor } from '../utils/tint';

describe('bandColor', () => {
  it('mixes in the share of the complement each theme keeps, as a percentage', () => {
    expect(bandColor('#336699', true)).toMatch(/ 38%, var\(--color-surface\)\)$/);
    expect(bandColor('#336699', false)).toMatch(/ 30%, white\)$/);
    expect(BAND_SHARE.dark * 100).toBeCloseTo(38);
  });
});
