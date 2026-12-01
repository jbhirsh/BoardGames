// A reader for the small zip a workflow artifact comes as (GitHub zips what
// upload-artifact sends): the files of its central directory, each stored or
// deflated, read into memory. Only the rulebook review's artifact is read
// (api/_lib/github.ts's reviewZip, a JSON and one picture), so it is held to
// a few files and a size cap, and refuses anything else it can't read
// plainly: a zip64, an encrypted or any other method's entry, a name that
// isn't a plain file name, or a file that inflates past its cap. Its input is
// outside input: every offset and length is checked before it is used, and a
// zip that isn't one is `null`, never a throw.

import { inflateRawSync } from 'node:zlib';

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** The most files read from a zip, and the most bytes any one may inflate to. */
export const ZIP_FILES_MAX = 8;
export const ZIP_FILE_MAX = 4 * 1024 * 1024;

const plainName = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name);

/** The files of a zip by name, or null when it isn't one this reads. */
export function unzip(bytes: Uint8Array): Map<string, Uint8Array> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (offset: number, size: number) => offset >= 0 && offset + size <= bytes.length;
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (count > ZIP_FILES_MAX || count === 0xffff) return null;
  const files = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (!at(offset, 46) || view.getUint32(offset, true) !== CENTRAL) return null;
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extra = view.getUint16(offset + 30, true);
    const comment = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    if (!at(offset + 46, nameLength) || (flags & 1) !== 0) return null;
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extra + comment;
    if (!plainName(name) || files.has(name) || size > ZIP_FILE_MAX) return null;
    if (!at(local, 30) || view.getUint32(local, true) !== LOCAL) return null;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (!at(start, compressed)) return null;
    const raw = bytes.subarray(start, start + compressed);
    try {
      const data = method === 0 ? raw : method === 8 ? inflateRawSync(raw, { maxOutputLength: ZIP_FILE_MAX }) : null;
      if (data === null || data.length !== size) return null;
      files.set(name, new Uint8Array(data));
    } catch {
      return null;
    }
  }
  return files;
}
