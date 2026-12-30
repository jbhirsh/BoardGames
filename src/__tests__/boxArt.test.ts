// @vitest-environment node
import { urlOf } from './helpers/urlOf';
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

// Fetching and cutting a moved game's box art: picture URL, address checks,
// limits (fake fetch), store errors, real sharp.

const THUMB = 'https://cf.geekdo-images.com/abc__thumb/img/sig=/fit-in/200x150/filters:strip_icc()/pic123.jpg';
const LARGE = 'https://cf.geekdo-images.com/abc__large/img/sig=/fit-in/1024x1024/filters:no_upscale()/pic123.jpg';
const URL_ = new URL(LARGE);

describe('artSources', () => {
  it("looks only at the game's own entry's main image, and nowhere without one", () => {
    expect(artSources({ bggId: 418059 })).toEqual([{ item: 418059 }]);
    for (const bggId of [null, 0, -3, 1.5, Number.NaN]) expect(artSources({ bggId })).toEqual([]);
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
    const request = fetchOf(() => Promise.resolve(new Response(bytes(10))));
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
        fetchOf(() => Promise.resolve(streamed(3, 4))),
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

  it.each([
    ['a 503', () => new Response('busy', { status: 503 })],
    ['a 429', () => new Response('slow down', { status: 429 })],
    ['a 202 (queued)', () => new Response('', { status: 202 })],
  ])('asks once more at once after %s, and takes the picture then', async (_what, first) => {
    const answers = [first, () => new Response(bytes(5))];
    const request = vi.fn<typeof fetch>(() => Promise.resolve(answers.shift()!()));
    expect(await downloadArt(URL_, request, OPEN)).toEqual(bytes(5));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('asks once more after a dropped connection, but only once', async () => {
    const request = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('fetch failed')));
    expect(await failure(downloadArt(URL_, request, OPEN))).toEqual([
      "BoardGameGeek's image server didn't answer",
      MOMENT,
    ]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does not ask again for a picture that is gone or too large, or once the deadline has passed', async () => {
    const gone = vi.fn<typeof fetch>(() => Promise.resolve(new Response('', { status: 404 })));
    await failure(downloadArt(URL_, gone, OPEN));
    expect(gone).toHaveBeenCalledTimes(1);
    const big = vi.fn<typeof fetch>(() => Promise.resolve(new Response(bytes(10))));
    await failure(downloadArt(URL_, big, OPEN, { maxBytes: 5 }));
    expect(big).toHaveBeenCalledTimes(1);
    const late = new AbortController();
    const down = vi.fn<typeof fetch>(() => {
      late.abort();
      return Promise.resolve(new Response('', { status: 503 }));
    });
    await failure(downloadArt(URL_, down, late.signal));
    expect(down).toHaveBeenCalledTimes(1);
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
      [
        () => Promise.resolve(new Response('busy', { status: 503 })),
        "BoardGameGeek's image server answered 503",
        MOMENT,
      ],
      [
        () => Promise.resolve(new Response('slow down', { status: 429 })),
        "BoardGameGeek's image server answered 429",
        MOMENT,
      ],
      [
        () => Promise.resolve(new Response('gone', { status: 404 })),
        'BoardGameGeek has no such picture (404)',
        LASTING,
      ],
      [
        () => Promise.resolve(new Response('gone', { status: 410 })),
        'BoardGameGeek has no such picture (410)',
        LASTING,
      ],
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
        fetchOf(() => new Promise<Response>((resolve) => resolve(new Response(body, { status: 503 })))),
        OPEN,
      ),
    );
    expect(cancelled).toHaveBeenCalled();
  });

  it('refuses a picture over its limit, by its stated length or as it arrives, for good', async () => {
    const stated = fetchOf(() =>
      Promise.resolve(new Response(bytes(10), { headers: { 'content-length': '2000000000' } })),
    );
    expect(await failure(downloadArt(URL_, stated, OPEN, { maxBytes: 1024 * 1024 }))).toEqual([
      "BoardGameGeek's picture is over 1 MB",
      LASTING,
    ]);
    const growing = fetchOf(() => Promise.resolve(streamed(5, 300 * 1024)));
    expect(await failure(downloadArt(URL_, growing, OPEN, { maxBytes: 1024 * 1024 }))).toEqual([
      "BoardGameGeek's picture is over 1 MB",
      LASTING,
    ]);
  });

  const MB = 1024 * 1024;
  const limit = { maxBytes: MB };

  it('takes a picture of exactly the limit, as its length says', async () => {
    const stated = fetchOf(() =>
      Promise.resolve(new Response(bytes(MB), { headers: { 'content-length': String(MB) } })),
    );
    expect(Buffer.compare(await downloadArt(URL_, stated, OPEN, limit), bytes(MB))).toBe(0);
  });

  it('takes a streamed picture of exactly the limit', async () => {
    const art = await downloadArt(
      URL_,
      fetchOf(() => Promise.resolve(streamed(2, MB / 2))),
      OPEN,
      limit,
    );
    expect(Buffer.compare(art, bytes(MB))).toBe(0);
  });

  it('refuses a streamed picture just over the limit', async () => {
    expect(
      await failure(
        downloadArt(
          URL_,
          fetchOf(() => Promise.resolve(streamed(2, MB / 2 + 1))),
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
          fetchOf(() => Promise.resolve(new Response(null))),
          OPEN,
        ),
      ),
    ).toEqual(["BoardGameGeek's image server answered 200", MOMENT]);
    expect(
      await failure(
        downloadArt(
          URL_,
          fetchOf(() => Promise.resolve(new Response(null, { status: 503 }))),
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
    const broken = fetchOf(() =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(bytes(4));
              controller.error(new Error('socket hang up'));
            },
          }),
        ),
      ),
    );
    expect(await failure(downloadArt(URL_, broken, OPEN))).toEqual([
      "BoardGameGeek's image server didn't answer",
      MOMENT,
    ]);
  });
});

describe('locateArt', () => {
  const ITEM = 'https://boardgamegeek.com/xmlapi2/thing?id=418059';
  const xml = (image: string) =>
    new Response(`<items><item id="418059"><thumbnail>${THUMB}</thumbnail>${image}</item></items>`);

  /** A fetch answering the entry's address, failing on any other. */
  const answering = (answer: () => Response) =>
    vi.fn<typeof fetch>((input) =>
      urlOf(input) === ITEM
        ? Promise.resolve(answer())
        : Promise.reject(new Error(`unexpected fetch of ${urlOf(input)}`)),
    );

  it("takes a picked cover's own address without asking BoardGameGeek", async () => {
    const request = vi.fn<typeof fetch>();
    expect((await locateArt({ image: LARGE }, request, OPEN)).href).toBe(URL_.href);
    expect(request).not.toHaveBeenCalled();
  });

  it("refuses a cover's address that isn't on BoardGameGeek's image host, for good", async () => {
    expect(await failure(locateArt({ image: 'https://evil.example/x.jpg' }, vi.fn<typeof fetch>(), OPEN))).toEqual([
      'BoardGameGeek has no download for that cover',
      LASTING,
    ]);
  });

  it("finds an entry's main image in its XML answer, sending the key and following no redirect", async () => {
    const request = answering(() => xml(`<image>${LARGE}</image>`));
    expect((await locateArt({ item: 418059 }, request, OPEN, 'tok')).href).toBe(URL_.href);
    expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error', headers: { Authorization: 'Bearer tok' } });
  });

  it('reads the address as text: its entities decoded', async () => {
    const encoded = LARGE.replace('=/', '&#61;/');
    expect(
      (
        await locateArt(
          { item: 418059 },
          answering(() => xml(`<image>\n ${encoded}\n</image>`)),
          OPEN,
          'tok',
        )
      ).href,
    ).toBe(URL_.href);
  });

  it('asks for the key before it asks BoardGameGeek anything', async () => {
    const request = vi.fn<typeof fetch>();
    expect(await failure(locateArt({ item: 418059 }, request, OPEN))).toEqual([
      "BoardGameGeek's key isn't set, so its picture can't be looked up",
      MOMENT,
    ]);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['an entry with no image', () => xml(''), 'BoardGameGeek has no picture for entry 418059', LASTING],
    ['an empty image', () => xml('<image></image>'), 'BoardGameGeek has no picture for entry 418059', LASTING],
    [
      'an image on another host',
      () => xml('<image>https://evil.example/x.jpg</image>'),
      'BoardGameGeek has no picture for entry 418059',
      LASTING,
    ],
    [
      'an entry that is gone',
      () => new Response('', { status: 404 }),
      'BoardGameGeek has no such picture (404)',
      LASTING,
    ],
    ['an error answer', () => new Response('', { status: 503 }), "BoardGameGeek's image server answered 503", MOMENT],
  ])('says so for %s', async (_what, answer, message, lasting) => {
    expect(await failure(locateArt({ item: 418059 }, answering(answer), OPEN, 'tok'))).toEqual([message, lasting]);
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
