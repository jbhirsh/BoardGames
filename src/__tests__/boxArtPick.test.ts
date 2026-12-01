// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parsePick } from '../../api/_lib/boxArtPick';

// The pick the owner sends with an add, an approval or an edit: held to its
// ranges where it enters the API (the resolvers check the cover is the
// game's own).

const ok = { imageId: 123, zoom: 0.5, x: 0.25, y: 1 };

describe('parsePick', () => {
  it('takes a cover with its zoom and position, rounded to a thousandth', () => {
    expect(parsePick(ok)).toEqual(ok);
    expect(parsePick({ imageId: 1, zoom: 0.123456, x: 0.1 + 0.2, y: -0 })).toEqual({
      imageId: 1,
      zoom: 0.123,
      x: 0.3,
      y: 0,
    });
    expect(Object.is(parsePick({ ...ok, y: -0 })?.y, 0)).toBe(true);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an array', [ok]],
    ['a string', 'pick'],
    ['a field left out', { imageId: 1, zoom: 0.5, x: 0.5 }],
    ['an unknown field', { ...ok, extra: 1 }],
    ['an image id of 0', { ...ok, imageId: 0 }],
    ['a negative image id', { ...ok, imageId: -4 }],
    ['a fractional image id', { ...ok, imageId: 1.5 }],
    ['an image id as a string', { ...ok, imageId: '123' }],
    ['an unsafe image id', { ...ok, imageId: 2 ** 53 }],
    ['zoom under 0', { ...ok, zoom: -0.001 }],
    ['zoom over 1', { ...ok, zoom: 1.0000001 }],
    ['x of NaN', { ...ok, x: Number.NaN }],
    ['y of Infinity', { ...ok, y: Number.POSITIVE_INFINITY }],
    ['zoom as a string', { ...ok, zoom: '0.5' }],
  ])('refuses %s', (_what, raw) => {
    expect(parsePick(raw)).toBeNull();
  });
});
