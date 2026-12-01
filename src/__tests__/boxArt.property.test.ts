// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { artSources, pictureUrl } from '../../api/_lib/boxArt';
import { coverSquare } from '../../api/_lib/coverArt';

// A game's `image` and BoardGameGeek id are stored data a move fetches by,
// BoardGameGeek's answer names the address it downloads, and a picture's
// size is whatever BoardGameGeek sends: all outside input. A failure prints
// the seed and the shrunk counterexample; pass them to fc.assert to replay it.

const HOST = 'cf.geekdo-images.com';
const anyLink = fc.oneof(
  fc.string(),
  fc.webUrl({ withQueryParameters: true, withFragments: true }),
  fc.string().map((s) => `https://${HOST}${s}`),
  fc.string().map((s) => `https://${HOST}/${s}`),
);
const anyImage = fc.option(anyLink, { nil: null });
const anyBggId = fc.option(fc.oneof(fc.integer(), fc.double()), { nil: null });

describe('artSources, for any image and BoardGameGeek id', () => {
  it('never throws, and answers positive whole ids, an image id first and the entry at most once, last', () => {
    fc.assert(
      fc.property(anyImage, anyBggId, (image, bggId) => {
        const sources = artSources({ image, bggId });
        expect(sources.length).toBeLessThanOrEqual(2);
        for (const source of sources) {
          const id = 'picture' in source ? source.picture : source.item;
          expect(Number.isSafeInteger(id) && id > 0).toBe(true);
        }
        expect(sources.filter((s) => 'item' in s)).toEqual(
          typeof bggId === 'number' && Number.isSafeInteger(bggId) && bggId > 0 ? [{ item: bggId }] : [],
        );
        if (sources.length === 2) expect('picture' in sources[0]!).toBe(true);
      }),
    );
  });

  it("reads the image id from any link to a picture on BoardGameGeek's image host, of any size", () => {
    const path = fc.stringMatching(/^[A-Za-z0-9_.\-/=():]{0,60}$/);
    const size = fc.constantFrom('__thumb', '__small', '__large', '__original', '');
    fc.assert(
      fc.property(
        size,
        path,
        fc.integer({ min: 1, max: 99_999_999 }),
        fc.constantFrom('jpg', 'png', 'webp'),
        (s, p, id, ext) => {
          expect(artSources({ image: `https://${HOST}/x${s}/${p}/pic${id}.${ext}`, bggId: null })).toEqual([
            { picture: id },
          ]);
        },
      ),
    );
  });
});

describe('pictureUrl, for anything BoardGameGeek answers', () => {
  it("never throws, and answers only an https address on BoardGameGeek's image host", () => {
    fc.assert(
      fc.property(fc.oneof(anyLink, fc.anything()), (raw) => {
        const url = pictureUrl(raw);
        if (url === null) return;
        expect([url.protocol, url.hostname, url.port, url.username, url.password]).toEqual([
          'https:',
          HOST,
          '',
          '',
          '',
        ]);
      }),
    );
  });
});

describe('coverSquare, for any picture size and focus', () => {
  it('is the largest square inside the picture', () => {
    const side = fc.integer({ min: 1, max: 20_000 });
    const focus = fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined });
    fc.assert(
      fc.property(side, side, focus, (w, h, f) => {
        const { x, y, side: s } = coverSquare(w, h, f);
        expect(s).toBe(Math.min(w, h));
        expect(x >= 0 && y >= 0 && x + s <= w && y + s <= h).toBe(true);
      }),
    );
  });
});
