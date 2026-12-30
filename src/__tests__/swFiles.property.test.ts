// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { filesIn, legacyKey } from '../sw/shell';
import { routeFor } from '../utils/offline';

// filesIn (sw/shell.ts) over an untrusted saved answer, and routeFor
// (utils/offline.ts) over any request.

const ORIGIN = 'https://game-room.example';
const hash = fc.stringMatching(/^[0-9a-f]{12}$/);
const path = fc.stringMatching(/^[a-z0-9.-]{1,20}$/);

describe('filesIn, for any answer', () => {
  it('never throws, and answers none or the files with a hash', async () => {
    await fc.assert(
      fc.property(fc.anything({ values: [fc.string(), fc.constant(null), fc.integer()] }), (answer) => {
        const read = () => filesIn(answer, ORIGIN);
        expect(read).not.toThrow();
        const files = read();
        if (files === null) return;
        expect(Object.keys(files.rulebooks).length + Object.keys(files.art).length).toBeGreaterThan(0);
        expect(Object.values({ ...files.rulebooks, ...files.art }).every((h) => h !== '')).toBe(true);
      }),
    );
  });

  it('reads back each file it was given with a hash, whichever way its address is written', async () => {
    await fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(path, hash), { minLength: 1, maxLength: 5, selector: ([p]) => p }),
        (books) => {
          const answer = {
            data: {
              games: {
                collection: books.map(([p, h], i) => ({
                  rulebooks: [
                    {
                      url: i % 2 === 0 ? `/rules/${p}.pdf` : `https://s.public.blob.vercel-storage.com/rules/${p}.pdf`,
                      hash: h,
                    },
                  ],
                })),
              },
            },
          };
          const files = filesIn(answer, ORIGIN)!;
          for (const [p, h] of books) expect(files.rulebookPaths.get(`/rules/${p}.pdf`)).toBe(h);
          expect(Object.keys(files.rulebooks)).toHaveLength(books.length);
        },
      ),
    );
  });
});

describe('legacyKey, for any address', () => {
  it('never throws, and is a path under the same name or none', async () => {
    await fc.assert(
      fc.property(fc.string(), (url) => {
        const key = legacyKey(url, ORIGIN);
        expect(key === null || key.startsWith('/')).toBe(true);
      }),
    );
  });

  it('is the path of an address on another host, and none for one on this site', async () => {
    await fc.assert(
      fc.property(fc.webUrl(), (url) => {
        const parsed = new URL(url);
        expect(legacyKey(url, ORIGIN)).toBe(parsed.origin === ORIGIN ? null : parsed.pathname);
      }),
    );
  });
});

describe('routeFor, for any request', () => {
  it('never throws, and never answers for another site that is not the store', async () => {
    await fc.assert(
      fc.property(
        fc.webUrl(),
        fc.constantFrom('GET', 'HEAD', 'POST', 'PUT'),
        fc.constantFrom('navigate', 'cors', 'no-cors'),
        (url, method, mode) => {
          const route = routeFor({ url, method, mode }, ORIGIN, new Set());
          const { origin } = new URL(url);
          if (origin !== ORIGIN && !/^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com$/.test(origin)) {
            expect(route).toBe('skip');
          }
        },
      ),
    );
  });
});
