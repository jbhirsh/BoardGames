// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { unzip } from '../../api/_lib/zip';
import { enc, zipOf } from './helpers/zip';

// The reader of a workflow artifact's zip (api/_lib/zip.ts): its files as
// upload-artifact writes them (deflated, sizes in the central directory),
// and everything else refused as null.

describe('unzip', () => {
  it.each([0, 8] as const)('reads stored and deflated files by name (method %i)', (method) => {
    const files = unzip(zipOf({ 'review.json': '{"a":1}', 'first-page.webp': 'RIFFxxxxWEBP' }, method));
    expect(new TextDecoder().decode(files?.get('review.json'))).toBe('{"a":1}');
    expect([...files!.keys()]).toEqual(['review.json', 'first-page.webp']);
  });

  it('refuses a name that is a path, a repeat, or too many files', () => {
    expect(unzip(zipOf({ 'a/b.json': '{}' }))).toBeNull();
    expect(unzip(zipOf({ '../x': '{}' }))).toBeNull();
    expect(unzip(zipOf(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`f${i}.txt`, 'x']))))).toBeNull();
  });

  it('refuses a zip that is cut, damaged or not a zip, and never throws on any bytes', () => {
    const good = zipOf({ 'review.json': '{"a":1}' });
    expect(unzip(good.subarray(0, good.length - 5))).toBeNull();
    expect(unzip(enc.encode('not a zip at all, but long enough to look'))).toBeNull();
    fc.assert(fc.property(fc.uint8Array({ maxLength: 300 }), (bytes) => void unzip(bytes)));
    fc.assert(
      fc.property(fc.nat(good.length - 1), fc.integer({ min: 0, max: 255 }), (at, value) => {
        const copy = good.slice();
        copy[at] = value;
        unzip(copy);
      }),
    );
  });
});
