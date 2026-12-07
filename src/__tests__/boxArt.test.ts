// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { ART_SIZE } from '../../api/_lib/coverArt';
import * as blob from '@vercel/blob';
import {
  ArtFailure,
  artSources,
  downloadArt,
  locateArt,
  pictureUrl,
  storeFailure,
  toBoxArt,
} from '../../api/_lib/boxArt';

// Fetching a moved game's box art from BoardGameGeek and cutting it as the
// site's: where its full-size picture is, the address checks, the requests'
// limits (with a fake fetch, no network), how the store's errors are sorted,
// and the cut, with the real sharp (coverArt.test.ts tests the cut itself).

const THUMB = 'https://cf.geekdo-images.com/abc__thumb/img/sig=/fit-in/200x150/filters:strip_icc()/pic123.jpg';
const LARGE = 'https://cf.geekdo-images.com/abc__large/img/sig=/fit-in/1024x1024/filters:no_upscale()/pic123.jpg';
const URL_ = new URL(LARGE);

describe('artSources', () => {
  it("looks first at the image id a thumbnail's link names, then at the game's entry", () => {
    expect(artSources({ image: THUMB, bggId: 418059 })).toEqual([{ picture: 123 }, { item: 418059 }]);
    expect(artSources({ image: LARGE, bggId: null })).toEqual([{ picture: 123 }]);
  });

  it.each([
    ['none', null],
    ['a path the app used to serve', '/images/wishlist/seti.jpg'],
    ['plain http', 'http://cf.geekdo-images.com/pic1.jpg'],
    ['another host', 'https://example.com/pic1.jpg'],
    ['a host that only starts like it', 'https://cf.geekdo-images.com.example.com/pic1.jpg'],
    ['a user before the host', 'https://cf.geekdo-images.com@example.com/pic1.jpg'],
    ['a port', 'https://cf.geekdo-images.com:8443/pic1.jpg'],
    ['a link naming no picture', 'https://cf.geekdo-images.com/abc/img/x.jpg'],
    ['a picture name that is not the last segment', 'https://cf.geekdo-images.com/pic1.jpg/extra'],
  ])("looks only at the game's entry for %s, and nowhere without one", (_what, image) => {
    expect(artSources({ image, bggId: 418059 })).toEqual([{ item: 418059 }]);
    expect(artSources({ image, bggId: null })).toEqual([]);
  });
});

describe('pictureUrl', () => {
  it("takes an https address on BoardGameGeek's image host, and nothing else", () => {
    expect(pictureUrl(LARGE)?.href).toBe(URL_.href);
    for (const raw of [undefined, 42, 'http://cf.geekdo-images.com/x.jpg', 'https://evil.example/x.jpg', 'nonsense'])
      expect(pictureUrl(raw)).toBeNull();
  });

  it('takes only a string: an array or object that reads as an address is not one', () => {
    expect(pictureUrl([LARGE])).toBeNull();
    expect(pictureUrl({ toString: () => LARGE })).toBeNull();
    expect(pictureUrl(URL_)).toBeNull();
  });
});

/** A fetch answering `answer` once, recording what it was asked. */
const fetchOf = (answer: () => Promise<Response>) => vi.fn<typeof fetch>(() => answer());

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill);

/** A body sent in `chunks` pieces of `size` bytes, with no length given ahead. */
const streamed = (chunks: number, size: number) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < chunks; i++) controller.enqueue(bytes(size));
        controller.close();
      },
    }),
  );

async function failure(p: Promise<unknown>): Promise<[string, boolean]> {
  try {
    await p;
  } catch (err) {
    if (err instanceof ArtFailure) return [err.message, err.lasting];
    throw err;
  }
  throw new Error('expected an ArtFailure');
}

/** No deadline: each request's own limit alone. */
const OPEN = new AbortController().signal;
const MOMENT = false;
const LASTING = true;

describe('downloadArt', () => {
  it('answers the picture, following no redirect and within its time', async () => {
    const request = fetchOf(async () => new Response(bytes(10)));
    expect(await downloadArt(URL_, request, OPEN)).toEqual(bytes(10));
    const [url, init] = request.mock.calls[0];
    expect(url).toBe(URL_);
    expect(init).toMatchObject({ redirect: 'error' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('reads a body sent in pieces whole', async () => {
    expect(
      await downloadArt(
        URL_,
        fetchOf(async () => streamed(3, 4)),
        OPEN,
      ),
    ).toEqual(bytes(12));
  });

  it('stops at the deadline, as a failure of the moment', async () => {
    const deadline = new AbortController();
    const request = vi.fn<typeof fetch>((_url, init) => {
      deadline.abort(new DOMException('late', 'TimeoutError'));
      return init!.signal!.aborted
        ? Promise.reject(new DOMException('aborted', 'TimeoutError'))
        : Promise.resolve(new Response(bytes(1)));
    });
    expect(await failure(downloadArt(URL_, request, deadline.signal))).toEqual([
      "BoardGameGeek's image server didn't answer",
      MOMENT,
    ]);
  });

  it('tells a failure of the moment from a picture that is gone', async () => {
    const cases: [() => Promise<Response>, string, boolean][] = [
      [() => Promise.reject(new TypeError('fetch failed')), "BoardGameGeek's image server didn't answer", MOMENT],
      [
        () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
        "BoardGameGeek's image server didn't answer",
        MOMENT,
      ],
      // A redirect isn't followed: fetch refuses it, as a network error.
      [
        () => Promise.reject(new TypeError('unexpected redirect')),
        "BoardGameGeek's image server didn't answer",
        MOMENT,
      ],
      [async () => new Response('busy', { status: 503 }), "BoardGameGeek's image server answered 503", MOMENT],
      [async () => new Response('slow down', { status: 429 }), "BoardGameGeek's image server answered 429", MOMENT],
      [async () => new Response('gone', { status: 404 }), 'BoardGameGeek has no such picture (404)', LASTING],
      [async () => new Response('gone', { status: 410 }), 'BoardGameGeek has no such picture (410)', LASTING],
    ];
    for (const [answer, message, lasting] of cases) {
      expect(await failure(downloadArt(URL_, fetchOf(answer), OPEN))).toEqual([message, lasting]);
    }
  });

  it("cancels an error answer's body rather than leave it open", async () => {
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel: cancelled });
    await failure(
      downloadArt(
        URL_,
        fetchOf(async () => new Response(body, { status: 503 })),
        OPEN,
      ),
    );
    expect(cancelled).toHaveBeenCalled();
  });

  it('refuses a picture over its limit, by its stated length or as it arrives, for good', async () => {
    const stated = fetchOf(async () => new Response(bytes(10), { headers: { 'content-length': '2000000000' } }));
    expect(await failure(downloadArt(URL_, stated, OPEN, { maxBytes: 1024 * 1024 }))).toEqual([
      "BoardGameGeek's picture is over 1 MB",
      LASTING,
    ]);
    const growing = fetchOf(async () => streamed(5, 300 * 1024));
    expect(await failure(downloadArt(URL_, growing, OPEN, { maxBytes: 1024 * 1024 }))).toEqual([
      "BoardGameGeek's picture is over 1 MB",
      LASTING,
    ]);
  });

  it('takes a picture of exactly the limit, stated or streamed, and refuses one byte more', async () => {
    const MB = 1024 * 1024;
    const limit = { maxBytes: MB };
    const stated = fetchOf(async () => new Response(bytes(MB), { headers: { 'content-length': String(MB) } }));
    expect(await downloadArt(URL_, stated, OPEN, limit)).toEqual(bytes(MB));
    expect(
      await downloadArt(
        URL_,
        fetchOf(async () => streamed(2, MB / 2)),
        OPEN,
        limit,
      ),
    ).toEqual(bytes(MB));
    expect(
      await failure(
        downloadArt(
          URL_,
          fetchOf(async () => streamed(2, MB / 2 + 1)),
          OPEN,
          limit,
        ),
      ),
    ).toEqual(["BoardGameGeek's picture is over 1 MB", LASTING]);
  });

  it('answers with no body as the status it came with, cancelling nothing', async () => {
    expect(
      await failure(
        downloadArt(
          URL_,
          fetchOf(async () => new Response(null)),
          OPEN,
        ),
      ),
    ).toEqual(["BoardGameGeek's image server answered 200", MOMENT]);
    expect(
      await failure(
        downloadArt(
          URL_,
          fetchOf(async () => new Response(null, { status: 503 })),
          OPEN,
        ),
      ),
    ).toEqual(["BoardGameGeek's image server answered 503", MOMENT]);
  });

  it("keeps what went wrong as the failure of the moment's cause", async () => {
    const refused = new TypeError('fetch failed');
    const err = await downloadArt(
      URL_,
      fetchOf(() => Promise.reject(refused)),
      OPEN,
    ).catch((e: unknown) => e);
    expect((err as ArtFailure).cause).toBe(refused);
  });

  it('says so when the body stops partway', async () => {
    const broken = fetchOf(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(bytes(4));
              controller.error(new Error('socket hang up'));
            },
          }),
        ),
    );
    expect(await failure(downloadArt(URL_, broken, OPEN))).toEqual([
      "BoardGameGeek's image server didn't answer",
      MOMENT,
    ]);
  });
});

describe('locateArt', () => {
  const ITEM = 'https://api.geekdo.com/api/geekitems?objectid=418059&objecttype=thing&nosession=1';
  const IMAGE = (id: number) => `https://api.geekdo.com/api/images/${id}`;
  const json = (body: unknown) => new Response(JSON.stringify(body));

  /** A fetch answering each address from `answers`, failing on any other. */
  const answering = (answers: Record<string, () => Response>) =>
    vi.fn<typeof fetch>((input) => {
      const answer = answers[String(input)];
      return answer ? Promise.resolve(answer()) : Promise.reject(new Error(`unexpected fetch of ${String(input)}`));
    });

  it("finds a picture's large download by its id, following no redirect", async () => {
    const request = answering({
      [IMAGE(123)]: () => json({ images: { large: { url: LARGE }, small: { url: THUMB } } }),
    });
    expect((await locateArt({ picture: 123 }, request, OPEN)).href).toBe(URL_.href);
    expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
  });

  it("finds an entry's main picture, falling back to its original size", async () => {
    const request = answering({
      [ITEM]: () => json({ item: { imageid: '123' } }),
      [IMAGE(123)]: () => json({ images: { original: { url: LARGE } } }),
    });
    expect((await locateArt({ item: 418059 }, request, OPEN)).href).toBe(URL_.href);
  });

  it('keeps the parse error as the cause of a page in place of JSON', async () => {
    const err = await locateArt({ item: 418059 }, answering({ [ITEM]: () => new Response('<html>') }), OPEN).catch(
      (e: unknown) => e,
    );
    expect((err as ArtFailure).cause).toBeInstanceOf(SyntaxError);
  });

  it.each([
    [
      'an answer that is JSON null',
      { [ITEM]: () => new Response('null') },
      'BoardGameGeek has no picture for entry 418059',
      LASTING,
    ],
    [
      'an image answer that is JSON null',
      { [ITEM]: () => json({ item: { imageid: 5 } }), [IMAGE(5)]: () => new Response('null') },
      'BoardGameGeek has no download for picture 5',
      LASTING,
    ],
    [
      'an entry with no picture',
      { [ITEM]: () => json({ item: { imageid: 0 } }) },
      'BoardGameGeek has no picture for entry 418059',
      LASTING,
    ],
    [
      'an entry that is gone',
      { [ITEM]: () => new Response('', { status: 404 }) },
      'BoardGameGeek has no such picture (404)',
      LASTING,
    ],
    [
      'a download on another host',
      {
        [ITEM]: () => json({ item: { imageid: 5 } }),
        [IMAGE(5)]: () => json({ images: { large: { url: 'https://evil.example/x.jpg' } } }),
      },
      'BoardGameGeek has no download for picture 5',
      LASTING,
    ],
    [
      'a page in place of JSON',
      { [ITEM]: () => new Response('<html>challenge</html>') },
      'BoardGameGeek sent a page in place of its data',
      MOMENT,
    ],
    [
      'an error answer',
      { [ITEM]: () => new Response('', { status: 503 }) },
      "BoardGameGeek's image server answered 503",
      MOMENT,
    ],
  ])('says so for %s', async (_what, answers, message, lasting) => {
    expect(await failure(locateArt({ item: 418059 }, answering(answers), OPEN))).toEqual([message, lasting]);
  });
});

describe('storeFailure', () => {
  it.each([
    ['the store down', new blob.BlobServiceNotAvailable()],
    ['the store busy', new blob.BlobServiceRateLimited(1)],
    ['the write aborted', new blob.BlobRequestAbortedError()],
    ['no answer in time', new DOMException('timed out', 'TimeoutError')],
    ['the write cut short', new DOMException('aborted', 'AbortError')],
    ['no answer at all', new TypeError('fetch failed')],
    ['an answer cut off', new TypeError('terminated')],
  ])('makes %s a failure of the moment, keeping its cause', (_what, err) => {
    const sorted = storeFailure(err, blob);
    expect(sorted).toBeInstanceOf(ArtFailure);
    expect([(sorted as ArtFailure).message, (sorted as ArtFailure).cause]).toEqual([
      "the file store didn't take it",
      err,
    ]);
  });

  it.each([
    ['a refused token', new blob.BlobAccessError()],
    // The client makes both a 5xx and the store's `not_allowed` of it: reported, as it can't tell.
    ['an unknown error', new blob.BlobUnknownError()],
    ['a store that is gone', new blob.BlobStoreNotFoundError()],
    ['a bug of ours', new TypeError('x is not a function')],
    ['another kind of DOMException', new DOMException('bad data', 'DataError')],
    ['a TypeError that is no network failure', new TypeError('terminated early')],
    ['a failed load of the client', new Error('Cannot find package')],
  ])('passes %s on as it is', (_what, err) => {
    expect(storeFailure(err, blob)).toBe(err);
  });
});

describe('toBoxArt', () => {
  it('cuts a picture as the box-art script cuts an unpinned cover: a square webp', async () => {
    const png = await sharp({ create: { width: 30, height: 60, channels: 3, background: '#2050a0' } })
      .png()
      .toBuffer();
    const meta = await sharp(await toBoxArt(new Uint8Array(png), sharp)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', ART_SIZE, ART_SIZE]);
  });

  it("says so, for good, when BoardGameGeek's answer isn't a picture", async () => {
    expect(await failure(toBoxArt(new TextEncoder().encode('<html>not a picture</html>'), sharp))).toEqual([
      "BoardGameGeek's answer isn't a picture",
      LASTING,
    ]);
  });
});
