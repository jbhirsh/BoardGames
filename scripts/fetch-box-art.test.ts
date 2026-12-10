// @vitest-environment node
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { testDb } from '../src/__tests__/helpers/testDb.ts';
import seed from '../test-fixtures/game-room.fixture.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import sharp from 'sharp';
import type { CoverCut } from '../api/_lib/coverArt.ts';
import { main, parseArgs, readGames, run, type Convert, type Game } from './fetch-box-art.ts';

type Fetch = typeof fetch;

/** A game as the script reads it. */
const game = (slug: string, name: string, bgg?: number): Game => ({ slug, name, bgg });

// Slugs that are COVERS' own, but for the two that are not in it, and Lost
// Cities, which is in COVERS and was on the wishlist.
const GAMES: Game[] = [
  game('catan', 'Catan', 13),
  game('azul', 'Azul', 230802),
  game('7-wonders', '7 Wonders', 68448),
  game('exploding-kittens', 'Exploding Kittens', 172225),
  game('dungeon-crawler-carl-rpg-starter-set', 'DCC RPG'),
  game('analyze-me', 'Analyze Me', 1),
  game('mystery', 'Mystery', 999),
  game('homemade', 'Homemade'),
  game('lost-cities', 'Lost Cities', 50),
];

const THING = (bgg: number) => `https://boardgamegeek.com/xmlapi2/thing?id=${bgg}&versions=1`;
/** The XML API's answer for a game: its main image, then each edition's, as `<image>` elements. */
const thing = (...pics: number[]) =>
  new Response(
    `<items><item>${pics.map((id) => `<image>https://cf.geekdo-images.com/x/img/sig=/0x0/pic${id}.jpg</image>`).join('')}</item></items>`,
  );
const PIC = (id: number) => `https://cf.geekdo-images.com/x/img/sig=/0x0/pic${id}.jpg`;
const status = (code: number) => new Response('', { status: code });

/** A fetch answering each URL from `answers`, failing a test that asks for any other. */
function fakeFetch(answers: Record<string, () => Response | Promise<Response>>) {
  return vi.fn<Fetch>((input) => {
    const answer = answers[String(input)];
    if (!answer) throw new Error(`unexpected fetch of ${String(input)}`);
    return Promise.resolve(answer());
  });
}

/**
 * The cutter (api/_lib/coverArt.ts's cutCover, tested there), faked: it
 * records each download's bytes and the cut asked for, and answers `webp`
 * as the picture cut from a `size` one.
 */
function fakeConvert(size: [number, number] = [1000, 800]) {
  const cuts: { bytes: string; cut: CoverCut }[] = [];
  const convert = vi.fn<Convert>((bytes, cut) => {
    cuts.push({ bytes: new TextDecoder().decode(bytes), cut });
    return Promise.resolve({ webp: new TextEncoder().encode('webp'), width: size[0], height: size[1] });
  });
  return { convert, cuts };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('readGames', () => {
  it("reads every game's id, name and BoardGameGeek id from the database, in id order", async () => {
    const db = await testDb();
    try {
      await importCollection(
        db.db,
        (seed.collection as CollectionGame[]).filter((g) => ['catan', 'azul', 'risk', 'uno', 'taboo'].includes(g.id)),
      );
      const games = await readGames(db.db);
      expect(games.map((g) => g.slug)).toEqual([...games.map((g) => g.slug)].sort());
      expect(games).toHaveLength(5);
      expect(games).toContainEqual({ name: 'Catan', slug: 'catan', bgg: 13 });
    } finally {
      db.close();
    }
  });

  it('leaves the id off a game with none', async () => {
    const db = await testDb();
    try {
      await importCollection(
        db.db,
        (seed.collection as CollectionGame[]).filter((g) => g.bggId === null),
      );
      expect((await readGames(db.db)).every((g) => g.bgg === undefined)).toBe(true);
    } finally {
      db.close();
    }
  });
});

describe('parseArgs and main', () => {
  it('reads the folder, the environment and the game ids, in any order', () => {
    expect(parseArgs([])).toEqual({ only: [] });
    expect(parseArgs(['catan', 'azul'])).toEqual({ only: ['catan', 'azul'] });
    expect(parseArgs(['preview', 'catan'])).toEqual({ name: 'preview', only: ['catan'] });
    expect(parseArgs(['--out', 'covers', 'production'])).toEqual({ out: 'covers', name: 'production', only: [] });
    expect(() => parseArgs(['--out'])).toThrow('--out needs a folder');
    expect(() => parseArgs(['--out', '--x'])).toThrow('--out needs a folder');
  });

  it('refuses an environment with no database, before doing anything', async () => {
    await expect(main({}, ['production'])).rejects.toThrow('TURSO_URL is not set');
  });
});

describe('run', () => {
  let out: string;
  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), 'box-art-test-'));
  });
  afterEach(() => rmSync(out, { recursive: true, force: true }));
  const go = (only: string[], deps: Omit<NonNullable<Parameters<typeof run>[2]>, 'out'>) =>
    run(GAMES, only, { out, token: 'tok', ...deps });

  it("refuses to run without BoardGameGeek's key, before fetching anything", async () => {
    const fetch = fakeFetch({});
    await expect(go(['catan'], { fetch, token: '' })).rejects.toThrow('BGG_API_TOKEN is not set');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses a name no game has, before fetching anything', async () => {
    const fetch = fakeFetch({});
    await expect(
      go(['catan', 'lost-cities', 'nope', 'seafarers'], { fetch, convert: fakeConvert().convert }),
    ).rejects.toThrow('not in the database: nope, seafarers');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("cuts a pinned cover found among the answer's pictures, and writes it as <id>.webp", async () => {
    const fetch = fakeFetch({
      [THING(13)]: () => thing(1, 9156909),
      [PIC(9156909)]: () => new Response('catan bytes'),
    });
    const { convert, cuts } = fakeConvert();
    expect(await go(['catan'], { fetch, convert })).toBe(1);
    expect(cuts).toEqual([{ bytes: 'catan bytes', cut: {} }]);
    const file = join(out, 'catan.webp');
    expect(readFileSync(file, 'utf8')).toBe('webp');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'User-Agent': 'TheGameRoom-art-script (personal collection site)',
      Authorization: 'Bearer tok',
    });
    // The picture's own host gets no key.
    expect(fetch.mock.calls[1][1]?.headers).toEqual({
      'User-Agent': 'TheGameRoom-art-script (personal collection site)',
    });
    expect(console.log).toHaveBeenCalledWith(`Catan: image 9156909 (1000x800) -> ${file}`);
    expect(console.log).toHaveBeenLastCalledWith('1 cover written.');
  });

  it('hands each pinned cut to the cutter', async () => {
    const fetch = fakeFetch({
      [THING(230802)]: () => thing(6973671),
      [PIC(6973671)]: () => new Response('azul'),
      [THING(68448)]: () => thing(1, 7416519),
      [PIC(7416519)]: () => new Response('7w'),
      [THING(172225)]: () => thing(2691976),
      [PIC(2691976)]: () => new Response('ek'),
    });
    const { convert, cuts } = fakeConvert();
    const games = ['azul', '7-wonders', 'exploding-kittens'];
    expect(await go(games, { fetch, convert })).toBe(3);
    // In GAMES' order.
    expect(cuts).toEqual([
      { bytes: 'azul', cut: {} },
      { bytes: '7w', cut: { box: [0.036, 0.032, 0.928, 0.936] } },
      { bytes: 'ek', cut: { fit: true } },
    ]);
    expect(console.log).toHaveBeenLastCalledWith('3 covers written.');
  });

  it('cuts with sharp when given no cutter: a 400 px square webp', async () => {
    const png = await sharp({ create: { width: 60, height: 90, channels: 3, background: '#336699' } })
      .png()
      .toBuffer();
    const fetch = fakeFetch({
      [THING(50)]: () => thing(4597095),
      [PIC(4597095)]: () => new Response(new Uint8Array(png)),
    });
    expect(await go(['lost-cities'], { fetch })).toBe(1);
    const meta = await sharp(readFileSync(join(out, 'lost-cities.webp'))).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 400, 400]);
    expect(console.log).toHaveBeenCalledWith(`Lost Cities: image 4597095 (60x90) -> ${join(out, 'lost-cities.webp')}`);
  });

  it('leaves a kept cover, and one with no BoardGameGeek id, as they are', async () => {
    const fetch = fakeFetch({});
    const { convert, cuts } = fakeConvert();
    expect(await go(['analyze-me', 'homemade', 'dungeon-crawler-carl-rpg-starter-set'], { fetch, convert })).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(cuts).toEqual([]);
    expect(console.log).toHaveBeenCalledWith(
      "Analyze Me: keeping its picture (BGG only has the 2011 tin; this edition's box front, flattened from a product photo)",
    );
    expect(console.warn).toHaveBeenCalledWith('Homemade: no bgg id, so nothing to fetch from; keeping its picture');
    expect(console.log).toHaveBeenLastCalledWith('0 covers written.');
  });

  it("keeps a pinned image the API doesn't list (a gallery one), saying how to fix it", async () => {
    const fetch = fakeFetch({ [THING(13)]: () => thing(1, 2) });
    const { convert, cuts } = fakeConvert();
    expect(await go(['catan'], { fetch, convert })).toBe(0);
    expect(cuts).toEqual([]);
    expect(console.warn).toHaveBeenCalledWith(
      "Catan: pinned image 9156909 isn't one the XML API lists (its gallery isn't there); keeping its picture",
    );
  });

  it("falls back to an unpinned game's main image, asking for it to be pinned", async () => {
    const fetch = fakeFetch({ [THING(999)]: () => thing(4242, 7), [PIC(4242)]: () => new Response('m') });
    const { convert, cuts } = fakeConvert();
    expect(await go(['mystery'], { fetch, convert })).toBe(1);
    expect(cuts).toEqual([{ bytes: 'm', cut: {} }]);
    expect(console.warn).toHaveBeenCalledWith(
      'Mystery: not in COVERS, using its main image 4242; check it is a flat front cover and pin it',
    );
  });

  it('keeps the art on disk where BGG has no image for it', async () => {
    const { convert, cuts } = fakeConvert();
    const cases: [Record<string, () => Response>, string][] = [
      [
        { [THING(999)]: () => new Response('<items><item></item></items>') },
        'Mystery: item 999 has no main image (200); keeping its picture',
      ],
      [
        { [THING(999)]: () => new Response('<html>a challenge page</html>') },
        'Mystery: item 999 has no main image (200); keeping its picture',
      ],
      [{ [THING(999)]: () => status(404) }, 'Mystery: item 999 has no main image (404); keeping its picture'],
      [
        { [THING(999)]: () => thing(1), [PIC(1)]: () => status(404) },
        'Mystery: download of image 1 answered 404; keeping its picture',
      ],
    ];
    for (const [answers, warning] of cases) {
      expect(await go(['mystery'], { fetch: fakeFetch(answers), convert })).toBe(0);
      expect(console.warn).toHaveBeenLastCalledWith(warning);
    }
    expect(cuts).toEqual([]);
  });

  it("takes only pictures on BoardGameGeek's image host from the answer", async () => {
    const xml =
      '<items><item><image>https://evil.example/pic5.jpg</image><image>https://cf.geekdo-images.com/x/pic6.jpg</image></item></items>';
    const fetch = fakeFetch({
      [THING(999)]: () => new Response(xml),
      'https://cf.geekdo-images.com/x/pic6.jpg': () => new Response('six'),
    });
    const { convert, cuts } = fakeConvert();
    expect(await go(['mystery'], { fetch, convert })).toBe(1);
    expect(cuts).toEqual([{ bytes: 'six', cut: {} }]);
    expect(fetch).not.toHaveBeenCalledWith('https://evil.example/pic5.jpg', expect.anything());
  });

  it('stops at a rate limit or a challenge page, keeping what it wrote', async () => {
    for (const code of [429, 403]) {
      const fetch = fakeFetch({
        [THING(13)]: () => thing(9156909),
        [PIC(9156909)]: () => new Response('catan'),
        [THING(230802)]: () => status(code),
      });
      expect(await go(['catan', 'azul', '7-wonders'], { fetch, convert: fakeConvert().convert })).toBe(1);
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(console.error).toHaveBeenLastCalledWith(
        `BoardGameGeek answered ${code} for ${THING(230802)}; stopping, re-run later for the rest.`,
      );
      expect(console.log).toHaveBeenLastCalledWith('1 cover written.');
    }
  });

  it('stops when BGG stalls, before answering or partway through its answer', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.reject(new DOMException('timed out', 'TimeoutError')));
    expect(await go(['catan'], { fetch, convert: fakeConvert().convert })).toBe(0);
    expect(console.error).toHaveBeenCalledWith(
      `BoardGameGeek stopped answering for ${THING(13)}; stopping, re-run later for the rest.`,
    );
    const stalled = new Response(
      new ReadableStream({ start: (c) => c.error(new DOMException('timed out', 'TimeoutError')) }),
    );
    const partway = fakeFetch({ [THING(13)]: () => thing(9156909), [PIC(9156909)]: () => stalled });
    expect(await go(['catan'], { fetch: partway, convert: fakeConvert().convert })).toBe(0);
    expect(console.error).toHaveBeenLastCalledWith(
      `BoardGameGeek stopped answering for ${PIC(9156909)}; stopping, re-run later for the rest.`,
    );
  });

  it('fails on any other error, keeping what it wrote', async () => {
    const fetch = fakeFetch({
      [THING(13)]: () => thing(9156909),
      [PIC(9156909)]: () => new Response('catan'),
      [THING(230802)]: () => Promise.reject(new TypeError('fetch failed')),
    });
    const { convert } = fakeConvert();
    await expect(go(['catan', 'azul'], { fetch, convert })).rejects.toThrow('fetch failed');
    expect(readdirSync(out)).toEqual(['catan.webp']);
  });

  it("writes a game's cover as <id>.webp in the folder, making it where there is none", async () => {
    const into = join(out, 'covers', 'here');
    const fetch = fakeFetch({ [THING(50)]: () => thing(4597095), [PIC(4597095)]: () => new Response('lc') });
    const { convert } = fakeConvert();
    expect(await run(GAMES, ['lost-cities'], { out: into, token: 'tok', fetch, convert })).toBe(1);
    expect(readdirSync(into)).toEqual(['lost-cities.webp']);
  });

  it('writes nothing when a run is stopped at its first game, but still makes the folder', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.resolve(status(429)));
    expect(await go(['lost-cities'], { fetch, convert: fakeConvert().convert })).toBe(0);
    expect(readdirSync(out)).toEqual([]);
  });

  it('goes through every game when given none', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.resolve(status(429)));
    await go([], { fetch, convert: fakeConvert().convert });
    // Catan is first, and stops the run.
    expect(fetch).toHaveBeenCalledWith(THING(13), expect.anything());
  });
});
