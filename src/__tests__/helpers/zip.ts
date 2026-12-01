// A zip as upload-artifact writes one, for the tests of the reader (api/_lib/zip.ts).
import { deflateRawSync } from 'node:zlib';

export const enc = new TextEncoder();
const crc = (b: Uint8Array) => {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};

/** A zip of `files`, each stored (method 0) or deflated (8). */
export function zipOf(files: Record<string, string>, method: 0 | 8 = 8, mangle?: (name: string) => string): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = enc.encode(text);
    const body = method === 8 ? deflateRawSync(data) : data;
    const nameBytes = enc.encode(mangle ? mangle(name) : name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, method, true);
    local.setUint32(14, crc(data), true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    const head = new Uint8Array(local.buffer);
    parts.push(head, nameBytes, body);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(10, method, true);
    c.setUint32(16, crc(data), true);
    c.setUint32(20, body.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, nameBytes.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nameBytes);
    offset += head.length + nameBytes.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, dir.length, true);
  end.setUint32(16, offset, true);
  return new Uint8Array(Buffer.concat([...parts, dir, new Uint8Array(end.buffer)]));
}
