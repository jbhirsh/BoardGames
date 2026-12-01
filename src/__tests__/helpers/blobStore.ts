import type { BlobFile, BlobStore } from '../../../scripts/blob-store';

/** A store held in memory, for the scripts' tests: files by path, and every write it was asked for. */
export interface FakeStore extends BlobStore {
  files: Map<string, { bytes: Uint8Array; uploadedAt: number }>;
  writes: Array<{ path: string; replace: boolean; contentType: string; maxAge: number }>;
}

/** A fake store holding `files` (path to bytes, each a string or bytes), written at time 1, 2, … in the order given. */
export function fakeStore(files: Record<string, string | Uint8Array> = {}): FakeStore {
  const held = new Map<string, { bytes: Uint8Array; uploadedAt: number }>();
  let clock = 0;
  for (const [path, bytes] of Object.entries(files)) {
    held.set(path, { bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, uploadedAt: ++clock });
  }
  const urlOf = (path: string) => `https://fake.blob/${path}`;
  const store: FakeStore = {
    files: held,
    writes: [],
    list: (prefix) =>
      Promise.resolve(
        [...held]
          .filter(([path]) => path.startsWith(prefix))
          .map(([path, f]): BlobFile => ({ path, url: urlOf(path), size: f.bytes.length, uploadedAt: f.uploadedAt })),
      ),
    read: (file) => {
      const f = held.get(file.path);
      return f ? Promise.resolve(f.bytes) : Promise.reject(new Error(`${file.path}: 404`));
    },
    write: (path, bytes, { contentType, maxAge, replace }) => {
      if (held.has(path) && !replace) return Promise.reject(new Error(`${path} already exists`));
      held.set(path, { bytes, uploadedAt: ++clock });
      store.writes.push({ path, replace, contentType, maxAge });
      return Promise.resolve();
    },
    remove: (path) => {
      held.delete(path);
      return Promise.resolve();
    },
  };
  return store;
}
