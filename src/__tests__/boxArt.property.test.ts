// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { artSources, pictureUrl } from '../../api/_lib/boxArt';
import { coverSquare } from '../../api/_lib/coverArt';

// A game's BoardGameGeek id is stored data a move fetches by,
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
const anyBggId = fc.option(fc.oneof(fc.integer(), fc.double()), { nil: null });

describe('artSources, for any BoardGameGeek id', () => {
  it('never throws, and answers the entry once, by a positive whole id, or nothing', () => {
    fc.assert(
      fc.property(anyBggId, (bggId) => {
        expect(artSources({ bggId })).toEqual(
          typeof bggId === 'number' && Number.isSafeInteger(bggId) && bggId > 0 ? [{ item: bggId }] : [],
        );
      }),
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
