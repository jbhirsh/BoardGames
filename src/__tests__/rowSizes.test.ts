// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { coverOffset, coverPose, coverScale, shortWay } from '../utils/rowSizes';

describe('the turned row', () => {
  it('has the middle cover largest, then each smaller down to a floor', () => {
    expect([0, 0.5, 1, 2, 3, 4, 9].map((a) => coverScale(a).toFixed(2))).toEqual([
      '1.36',
      '1.13',
      '0.90',
      '0.78',
      '0.66',
      '0.56',
      '0.56',
    ]);
  });

  it('keeps the gaps between covers even: each centre is the widths and gaps before it', () => {
    // The area under the sizes, added up in small steps.
    const stepped = (to: number) => {
      let x = 0;
      for (let t = 0; t < to - 1e-9; t += 0.001) x += 0.001 * (coverScale(t + 0.0005) * 48 + 8 * 0.8);
      return x;
    };
    for (const a of [0.5, 1, 2.5, 3.8, 6]) expect(coverOffset(a, 48, 8)).toBeCloseTo(stepped(a), 1);
    expect(coverOffset(0, 48, 8)).toBe(0);
  });

  it('goes the shorter way round a loop', () => {
    expect([0, 1, 29, 30, 31, -16, 14, 15].map((d) => shortWay(d, 30))).toEqual([0, 1, -1, 0, 1, 14, 14, -15]);
  });

  it('rests where the row is, and turns to the middle cover dropped and the rest darker', () => {
    expect(coverPose(3, 0, 48, 8, false)).toMatchObject({ x: 168, scale: 1, dark: 0, z: 188 });
    expect(coverPose(3, 0, 48, 8, false).y).toBeCloseTo(0);
    expect(coverPose(0, 1, 48, 8, false)).toMatchObject({ x: 0, y: 12, scale: 1.36, dark: 0, z: 200 });
    expect(coverPose(0, 1, 80, 14, true).y).toBe(16);
    const side = coverPose(-2, 1, 48, 8, false);
    expect(side.x).toBeCloseTo(-coverOffset(2, 48, 8));
    expect(side.y).toBeCloseTo((coverScale(2) - 1) * 24);
    expect(side.dark).toBeCloseTo(0.32);
    expect(coverPose(9, 1, 48, 8, false).dark).toBe(0.45);
    // The ease past the end of a turn never darkens a cover below nothing.
    expect(coverPose(2, -0.1, 48, 8, false).dark).toBe(0);
  });
});
