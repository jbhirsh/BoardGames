// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { list, put } from '@vercel/blob';
import { cachedReads, limitedReads, vercelStore, type BlobFile, type BlobStore } from './blob-store.ts';

vi.mock('@vercel/blob', () => ({ list: vi.fn(), put: vi.fn() }));

// The store over @vercel/blob, which is mocked: no request leaves the test.

const blob = (pathname: string, size = 3) => ({
  pathname,
  url: `https://x.public.blob.vercel-storage.com/${pathname}`,
  size,
  uploadedAt: new Date(1000),
});

beforeEach(() => vi.resetAllMocks());

describe('vercelStore', () => {
  it('refuses to start without the token, naming it', () => {
    expect(() => vercelStore(undefined)).toThrow('BLOB_READ_WRITE_TOKEN is not set');
  });

  it('lists every page of a folder, in the shape the scripts read', async () => {
    vi.mocked(list)
      .mockResolvedValueOnce({ blobs: [blob('rules/a.pdf')], cursor: 'next', hasMore: true } as never)
      .mockResolvedValueOnce({ blobs: [blob('rules/b.pdf', 9)], hasMore: false } as never);

    const files = await vercelStore('tok').list('rules/');

    expect(files).toEqual([
      { path: 'rules/a.pdf', url: 'https://x.public.blob.vercel-storage.com/rules/a.pdf', size: 3, uploadedAt: 1000 },
      { path: 'rules/b.pdf', url: 'https://x.public.blob.vercel-storage.com/rules/b.pdf', size: 9, uploadedAt: 1000 },
    ]);
    expect(list).toHaveBeenNthCalledWith(1, { prefix: 'rules/', token: 'tok', cursor: undefined, limit: 1000 });
    expect(list).toHaveBeenNthCalledWith(2, { prefix: 'rules/', token: 'tok', cursor: 'next', limit: 1000 });
  });

  it("reads a file's bytes from its address, and says which file when it can't", async () => {
    const request = vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('ok.pdf') ? new Response(new Uint8Array([1, 2, 3])) : new Response('no', { status: 404 }),
      ),
    );
    const store = vercelStore('tok', request as unknown as typeof fetch);
    const file = { path: 'rules/ok.pdf', url: 'https://h/rules/ok.pdf', size: 3, uploadedAt: 0 };

    expect(await store.read(file)).toEqual(new Uint8Array([1, 2, 3]));
    await expect(store.read({ ...file, path: 'rules/gone.pdf', url: 'https://h/rules/gone.pdf' })).rejects.toThrow(
      'rules/gone.pdf: 404',
    );
  });

  it('writes a public file at exactly its path, overwriting only when told to', async () => {
    const store = vercelStore('tok');
    await store.write('rules/a.pdf', new Uint8Array([7]), {
      contentType: 'application/pdf',
      maxAge: 60,
      replace: false,
    });
    await store.write('rules/a.pdf', new Uint8Array([7]), {
      contentType: 'application/pdf',
      maxAge: 60,
      replace: true,
    });

    expect(put).toHaveBeenNthCalledWith(1, 'rules/a.pdf', Buffer.from([7]), {
      access: 'public',
      token: 'tok',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: 'application/pdf',
      cacheControlMaxAge: 60,
    });
    expect(vi.mocked(put).mock.calls[1][2]).toMatchObject({ allowOverwrite: true });
  });
});

describe('limitedReads and cachedReads', () => {
  const file = (path: string, size: number): BlobFile => ({ path, url: `https://x/${path}`, size, uploadedAt: 1 });
  const fake = (): { store: BlobStore; reads: string[] } => {
    const reads: string[] = [];
    const store: BlobStore = {
      list: () => Promise.resolve([]),
      read: (f) => (reads.push(f.path), Promise.resolve(new Uint8Array(f.size))),
      write: () => Promise.resolve(),
      remove: () => Promise.resolve(),
    };
    return { store, reads };
  };

  it('stops a run before the read that would take it past the limit, counting what it has read', async () => {
    const { store, reads } = fake();
    const limited = limitedReads(store, 10);

    await limited.read(file('rules/a.pdf', 6));
    await expect(limited.read(file('rules/b.pdf', 5))).rejects.toThrow(
      'rules/b.pdf: reading it would take this run past 0 MB of downloads',
    );
    await limited.read(file('rules/c.pdf', 4));
    expect(reads).toEqual(['rules/a.pdf', 'rules/c.pdf']);
  });

  it('reads a file once however often it is asked for, and again when it has changed', async () => {
    const { store, reads } = fake();
    const cached = cachedReads(store);

    await cached.read(file('rules/a.pdf', 3));
    await cached.read(file('rules/a.pdf', 3));
    await cached.read({ ...file('rules/a.pdf', 3), uploadedAt: 2 });
    expect(reads).toEqual(['rules/a.pdf', 'rules/a.pdf']);
  });

  it('forgets a read that failed, so a second try reads again', async () => {
    const { store } = fake();
    const failing = vi.fn().mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce(new Uint8Array(1));
    const cached = cachedReads({ ...store, read: failing });

    await expect(cached.read(file('rules/a.pdf', 1))).rejects.toThrow('503');
    await cached.read(file('rules/a.pdf', 1)).catch(() => {});
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
