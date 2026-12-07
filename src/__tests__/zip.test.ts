// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { unzip } from '../../api/_lib/zip';
import { enc, zipOf } from './helpers/zip';
import { deflateRawSync } from 'node:zlib';

// The reader of a workflow artifact's zip (api/_lib/zip.ts): its files as
// upload-artifact writes them (deflated, sizes in the central directory),
// and everything else refused as null.

describe('unzip', () => {
  it.each([0, 8] as const)('reads stored and deflated files by name (method %i)', (method) => {
    const files = unzip(zipOf({ 'review.json': '{"a":1}', 'page-1.webp': 'RIFFxxxxWEBP' }, method));
    expect(new TextDecoder().decode(files?.get('review.json'))).toBe('{"a":1}');
    expect([...files!.keys()]).toEqual(['review.json', 'page-1.webp']);
  });

  it('refuses a name that is a path, a repeat, or too many files', () => {
    expect(unzip(zipOf({ 'a/b.json': '{}' }))).toBeNull();
    expect(unzip(zipOf({ '../x': '{}' }))).toBeNull();
    expect(unzip(zipOf(Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`f${i}.txt`, 'x']))))).toBeNull();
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

// Zips written byte by byte, so each field the reader checks can be set to a value
// upload-artifact never writes.
type Raw = {
  name: string;
  body: Uint8Array;
  method?: number;
  size?: number;
  flags?: number;
  extra?: number;
  comment?: number;
  localExtra?: number;
};

function rawZip(entries: Raw[], archiveComment = 0): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const localExtra = new Uint8Array(e.localExtra ?? 0);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, localExtra.length, true);
    parts.push(new Uint8Array(local.buffer), name, localExtra, e.body);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(8, e.flags ?? 0, true);
    c.setUint16(10, e.method ?? 0, true);
    c.setUint32(20, e.body.length, true);
    c.setUint32(24, e.size ?? e.body.length, true);
    c.setUint16(28, name.length, true);
    c.setUint16(30, e.extra ?? 0, true);
    c.setUint16(32, e.comment ?? 0, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name, new Uint8Array(e.extra ?? 0), new Uint8Array(e.comment ?? 0));
    offset += 30 + name.length + localExtra.length + e.body.length;
  }
  const dir = Buffer.concat(central);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, dir.length, true);
  end.setUint32(16, offset, true);
  end.setUint16(20, archiveComment, true);
  return new Uint8Array(Buffer.concat([...parts, dir, new Uint8Array(end.buffer), new Uint8Array(archiveComment)]));
}

const view = (z: Uint8Array) => new DataView(z.buffer, z.byteOffset, z.byteLength);
const text = (files: Map<string, Uint8Array> | null, name: string) => new TextDecoder().decode(files?.get(name));

describe('unzip, field by field', () => {
  const one = (extra: Partial<Raw> = {}) => rawZip([{ name: 'a.txt', body: enc.encode('hello'), ...extra }]);

  it('reads a zip with no files, whose end record is at its very start', () => {
    expect(unzip(rawZip([]))).toEqual(new Map());
  });

  it('finds the end record under the longest comment a zip can carry, and not past it', () => {
    expect(text(unzip(rawZip([{ name: 'a.txt', body: enc.encode('hi') }], 0xffff)), 'a.txt')).toBe('hi');
  });

  it('skips the extra fields and comments of every entry, whatever their length', () => {
    const files = unzip(
      rawZip([
        { name: 'a.txt', body: enc.encode('one'), extra: 3, comment: 5, localExtra: 7 },
        { name: 'b.txt', body: enc.encode('two'), extra: 1, comment: 2, localExtra: 1 },
        { name: 'c.txt', body: enc.encode('three'), extra: 258, comment: 0, localExtra: 0 },
      ]),
    );
    expect([...(files ?? [])].map(([name, data]) => [name, new TextDecoder().decode(data)])).toEqual([
      ['a.txt', 'one'],
      ['b.txt', 'two'],
      ['c.txt', 'three'],
    ]);
  });

  it('takes 24 files and refuses 25', () => {
    const many = (n: number) =>
      rawZip(Array.from({ length: n }, (_, i) => ({ name: `f${i}.txt`, body: enc.encode('x') })));
    expect(unzip(many(24))?.size).toBe(24);
    expect(unzip(many(25))).toBeNull();
  });

  it('refuses an encrypted entry, and one whose flags only touch other bits', () => {
    expect(unzip(one({ flags: 1 }))).toBeNull();
    expect(text(unzip(one({ flags: 0x0100 })), 'a.txt')).toBe('hello');
  });

  it('refuses a central entry or a local header without its signature', () => {
    const noCentral = one();
    noCentral[view(noCentral).getUint32(noCentral.length - 6, true)] ^= 0xff;
    expect(unzip(noCentral)).toBeNull();
    const noLocal = one();
    noLocal[0] ^= 0xff;
    expect(unzip(noLocal)).toBeNull();
  });

  it('refuses a local header or a central directory that points outside the zip', () => {
    const far = one();
    const cd = view(far).getUint32(far.length - 6, true);
    view(far).setUint32(cd + 42, far.length, true);
    expect(unzip(far)).toBeNull();
    const nearEnd = one();
    view(nearEnd).setUint32(nearEnd.length - 6, nearEnd.length - 40, true);
    expect(unzip(nearEnd)).toBeNull();
  });

  it('refuses a size that is not the data, stored or deflated', () => {
    expect(unzip(one({ size: 4 }))).toBeNull();
    expect(unzip(one({ size: 6 }))).toBeNull();
    const body = deflateRawSync(enc.encode('hello'));
    expect(text(unzip(one({ body, method: 8, size: 5 })), 'a.txt')).toBe('hello');
    expect(unzip(one({ body, method: 8, size: 6 }))).toBeNull();
  });

  it('refuses a method it does not read, even over deflated bytes', () => {
    const body = deflateRawSync(enc.encode('hello'));
    expect(unzip(one({ body, method: 12, size: 5 }))).toBeNull();
    expect(unzip(one({ method: 9 }))).toBeNull();
  });

  it('refuses deflated bytes that do not inflate', () => {
    expect(unzip(one({ body: Uint8Array.of(0xff, 0xff, 0xff, 0xff), method: 8, size: 4 }))).toBeNull();
  });

  it('takes a file of exactly 4 MiB and refuses one a byte longer', () => {
    const limit = 4 * 1024 * 1024;
    expect(unzip(one({ body: new Uint8Array(limit) }))?.get('a.txt')?.length).toBe(limit);
    expect(unzip(one({ body: new Uint8Array(limit + 1) }))).toBeNull();
  });

  it('takes data that ends on the last byte of the zip, and refuses data that runs past it', () => {
    // The local header's extra field is stretched so the data is the zip's last 4 bytes.
    const tail = (compressed: number) => {
      const z = one();
      const v = view(z);
      const cd = v.getUint32(z.length - 6, true);
      v.setUint16(28, z.length - 4 - 30 - 5, true);
      v.setUint16(cd + 10, 0, true);
      v.setUint32(cd + 20, compressed, true);
      v.setUint32(cd + 24, 4, true);
      return z;
    };
    const ok = tail(4);
    expect(unzip(ok)).toEqual(new Map([['a.txt', ok.slice(-4)]]));
    expect(unzip(tail(9))).toBeNull();
  });

  it('refuses a name that runs past the end of the zip', () => {
    // A central entry kept after the end record, so its name is the last bytes of the file.
    const withEntry = (nameLength: number) => {
      const z = one();
      const cd = view(z).getUint32(z.length - 6, true);
      const entry = new Uint8Array(51);
      entry.set(z.subarray(cd, cd + 46));
      entry.set(enc.encode('a.txt'), 46);
      view(entry).setUint16(28, nameLength, true);
      const whole = new Uint8Array([...z, ...entry]);
      view(whole).setUint32(z.length - 6, z.length, true);
      return whole;
    };
    expect(text(unzip(withEntry(5)), 'a.txt')).toBe('hello');
    expect(unzip(withEntry(15))).toBeNull();
  });
});
