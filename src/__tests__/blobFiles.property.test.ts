// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  artPath,
  blobBaseUrl,
  blobUrl,
  contentHash,
  parseArtPath,
  parseRulebookPath,
  rulebookPath,
} from '../../api/_lib/blobFiles';

// The token (set in Vercel) and the paths (from Blob's own listing) are outside input.

const anything = fc.oneof(fc.string(), fc.constant(undefined));
const word = fc.stringMatching(/^[A-Za-z0-9]{1,30}$/);
const gameId = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,40}$/);
const hash = fc.stringMatching(/^[0-9a-f]{12}$/);

describe('blobBaseUrl, for any token', () => {
  it('never throws, and answers an https store address or null', async () => {
    await fc.assert(
      fc.property(anything, (token) => {
        const base = blobBaseUrl(token);
        expect(base === null || /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com$/.test(base)).toBe(true);
      }),
    );
  });

  it("names the store by the token's id, whatever its secret is", async () => {
    await fc.assert(
      fc.property(word, word, (id, secret) => {
        expect(blobBaseUrl(`vercel_blob_rw_${id}_${secret}`)).toBe(
          `https://${id.toLowerCase()}.public.blob.vercel-storage.com`,
        );
      }),
    );
  });
});

describe('the paths', () => {
  it('read back the game and hash a box art path was made from', async () => {
    await fc.assert(
      fc.property(gameId, hash, (id, h) => {
        expect(parseArtPath(artPath(id, h))).toEqual({ gameId: id, hash: h });
      }),
    );
  });

  it('read back the key a rulebook path was made from, in its default place or the site’s own', async () => {
    await fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9][a-z0-9.-]{0,40}$/), (key) => {
        expect(parseRulebookPath(rulebookPath(key))).toBe(key);
        expect(parseRulebookPath(`site/${rulebookPath(key)}`)).toBe(key);
      }),
    );
  });

  it('never throw on any path, and a path is one or the other at most', async () => {
    await fc.assert(
      fc.property(fc.string(), (path) => {
        expect(parseArtPath(path) === null || parseRulebookPath(path) === null).toBe(true);
      }),
    );
  });

  it('make an address with no raw reserved character in a segment', async () => {
    await fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 4 }), (parts) => {
        const url = blobUrl('https://x.public.blob.vercel-storage.com', parts.join('/'));
        const rest = url.slice('https://x.public.blob.vercel-storage.com/'.length);
        expect(rest).not.toMatch(/[?# ]/);
      }),
    );
  });
});

describe('contentHash, for any bytes', () => {
  it('is 12 hex digits, and the same for a copy', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (bytes) => {
        expect(contentHash(bytes)).toMatch(/^[0-9a-f]{12}$/);
        expect(contentHash(bytes.slice())).toBe(contentHash(bytes));
      }),
    );
  });
});
