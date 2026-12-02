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

const ITEM = (bgg: number) => `https://api.geekdo.com/api/geekitems?objectid=${bgg}&objecttype=thing&nosession=1`;
const IMAGE = (id: number) => `https://api.geekdo.com/api/images/${id}`;
const json = (body: unknown) => new Response(JSON.stringify(body));
const sizes = (url: string) => json({ images: { large: { url } } });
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
  const go = (only: string[], deps: Omit<Parameters<typeof run>[2] & object, 'out'>) =>
    run(GAMES, only, { out, ...deps });

  it('refuses a name no game has, before fetching anything', async () => {
    const fetch = fakeFetch({});
    await expect(
      go(['catan', 'lost-cities', 'nope', 'seafarers'], { fetch, convert: fakeConvert().convert }),
    ).rejects.toThrow('not in the database: nope, seafarers');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('cuts a pinned cover, downloading it once, and writes it as <id>.webp', async () => {
    const fetch = fakeFetch({
      [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
      'https://cf.geekdo.com/catan.jpg': () => new Response('catan bytes'),
    });
    const { convert, cuts } = fakeConvert();
    expect(await go(['catan'], { fetch, convert })).toBe(1);
    expect(cuts).toEqual([{ bytes: 'catan bytes', cut: {} }]);
    const file = join(out, 'catan.webp');
    expect(readFileSync(file, 'utf8')).toBe('webp');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'User-Agent': 'TheGameRoom-art-script (personal collection site)',
    });
    expect(console.log).toHaveBeenCalledWith(`Catan: image 9156909 (1000x800) -> ${file}`);
    expect(console.log).toHaveBeenLastCalledWith('1 cover written.');
  });

  it('hands each pinned cut to the cutter, falling back to the original size', async () => {
    const fetch = fakeFetch({
      [IMAGE(6973671)]: () => sizes('https://cf.geekdo.com/azul.jpg'),
      'https://cf.geekdo.com/azul.jpg': () => new Response('azul'),
      [IMAGE(7416519)]: () => json({ images: { original: { url: 'https://cf.geekdo.com/7w.png' } } }),
      'https://cf.geekdo.com/7w.png': () => new Response('7w'),
      [IMAGE(2691976)]: () => sizes('https://cf.geekdo.com/ek.jpg'),
      'https://cf.geekdo.com/ek.jpg': () => new Response('ek'),
      [IMAGE(9629120)]: () => sizes('https://cf.geekdo.com/dcc.jpg'),
      'https://cf.geekdo.com/dcc.jpg': () => new Response('dcc'),
    });
    const { convert, cuts } = fakeConvert();
    const games = ['azul', '7-wonders', 'exploding-kittens', 'dungeon-crawler-carl-rpg-starter-set'];
    expect(await go(games, { fetch, convert })).toBe(4);
    // In GAMES' order.
    expect(cuts).toEqual([
      { bytes: 'azul', cut: {} },
      { bytes: '7w', cut: { box: [0.036, 0.032, 0.928, 0.936] } },
      { bytes: 'ek', cut: { fit: true } },
      { bytes: 'dcc', cut: { box: [0, 0, 0.775, 1], fit: true, pad: '#ffffff' } },
    ]);
    expect(console.log).toHaveBeenLastCalledWith('4 covers written.');
  });

  it('cuts with sharp when given no cutter: a 400 px square webp', async () => {
    const png = await sharp({ create: { width: 60, height: 90, channels: 3, background: '#336699' } })
      .png()
      .toBuffer();
    const fetch = fakeFetch({
      [IMAGE(4597095)]: () => sizes('https://cf.geekdo.com/lc.png'),
      'https://cf.geekdo.com/lc.png': () => new Response(new Uint8Array(png)),
    });
    expect(await go(['lost-cities'], { fetch })).toBe(1);
    const meta = await sharp(readFileSync(join(out, 'lost-cities.webp'))).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 400, 400]);
    expect(console.log).toHaveBeenCalledWith(`Lost Cities: image 4597095 (60x90) -> ${join(out, 'lost-cities.webp')}`);
  });

  it('leaves a kept cover, and one with neither a pin nor an id, as they are', async () => {
    const fetch = fakeFetch({});
    const { convert, cuts } = fakeConvert();
    expect(await go(['analyze-me', 'homemade'], { fetch, convert })).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(cuts).toEqual([]);
    expect(console.log).toHaveBeenCalledWith(
      "Analyze Me: keeping its picture (BGG only has the 2011 tin; this edition's box front, flattened from a product photo)",
    );
    expect(console.warn).toHaveBeenCalledWith('Homemade: no bgg id and no entry in COVERS; keeping its picture');
    expect(console.log).toHaveBeenLastCalledWith('0 covers written.');
  });

  it("falls back to an unpinned game's main image, asking for it to be pinned", async () => {
    const fetch = fakeFetch({
      [ITEM(999)]: () => json({ item: { imageid: '4242' } }),
      [IMAGE(4242)]: () => sizes('https://cf.geekdo.com/m.jpg'),
      'https://cf.geekdo.com/m.jpg': () => new Response('m'),
    });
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
      [{ [ITEM(999)]: () => json({ item: {} }) }, 'Mystery: item 999 has no main image (200); keeping its picture'],
      [
        { [ITEM(999)]: () => new Response('<html>a challenge page</html>') },
        'Mystery: item 999 has no main image (200); keeping its picture',
      ],
      [{ [ITEM(999)]: () => status(404) }, 'Mystery: item 999 has no main image (404); keeping its picture'],
      [
        { [ITEM(999)]: () => json({ item: { imageid: '1' } }), [IMAGE(1)]: () => status(500) },
        'Mystery: image 1 answered 500; keeping its picture',
      ],
      [
        { [ITEM(999)]: () => json({ item: { imageid: '1' } }), [IMAGE(1)]: () => json({ images: {} }) },
        'Mystery: image 1 has no download; keeping its picture',
      ],
      [
        {
          [ITEM(999)]: () => json({ item: { imageid: '1' } }),
          [IMAGE(1)]: () => sizes('https://cf.geekdo.com/1.jpg'),
          'https://cf.geekdo.com/1.jpg': () => status(404),
        },
        'Mystery: download of image 1 answered 404; keeping its picture',
      ],
    ];
    for (const [answers, warning] of cases) {
      expect(await go(['mystery'], { fetch: fakeFetch(answers), convert })).toBe(0);
      expect(console.warn).toHaveBeenLastCalledWith(warning);
    }
    expect(cuts).toEqual([]);
  });

  it('stops at a rate limit or a challenge page, keeping what it wrote', async () => {
    for (const code of [429, 403]) {
      const fetch = fakeFetch({
        [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
        'https://cf.geekdo.com/catan.jpg': () => new Response('catan'),
        [IMAGE(6973671)]: () => status(code),
      });
      expect(await go(['catan', 'azul', '7-wonders'], { fetch, convert: fakeConvert().convert })).toBe(1);
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(console.error).toHaveBeenLastCalledWith(
        `BoardGameGeek answered ${code} for ${IMAGE(6973671)}; stopping, re-run later for the rest.`,
      );
      expect(console.log).toHaveBeenLastCalledWith('1 cover written.');
    }
  });

  it('stops when BGG stalls, before answering or partway through its answer', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.reject(new DOMException('timed out', 'TimeoutError')));
    expect(await go(['catan'], { fetch, convert: fakeConvert().convert })).toBe(0);
    expect(console.error).toHaveBeenCalledWith(
      `BoardGameGeek stopped answering for ${IMAGE(9156909)}; stopping, re-run later for the rest.`,
    );
    const stalled = new Response(
      new ReadableStream({ start: (c) => c.error(new DOMException('timed out', 'TimeoutError')) }),
    );
    const partway = fakeFetch({
      [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
      'https://cf.geekdo.com/catan.jpg': () => stalled,
    });
    expect(await go(['catan'], { fetch: partway, convert: fakeConvert().convert })).toBe(0);
    expect(console.error).toHaveBeenLastCalledWith(
      'BoardGameGeek stopped answering for https://cf.geekdo.com/catan.jpg; stopping, re-run later for the rest.',
    );
  });

  it('fails on any other error, keeping what it wrote', async () => {
    const fetch = fakeFetch({
      [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
      'https://cf.geekdo.com/catan.jpg': () => new Response('catan'),
      [IMAGE(6973671)]: () => Promise.reject(new TypeError('fetch failed')),
    });
    const { convert } = fakeConvert();
    await expect(go(['catan', 'azul'], { fetch, convert })).rejects.toThrow('fetch failed');
    expect(readdirSync(out)).toEqual(['catan.webp']);
  });

  it("writes a game's cover as <id>.webp in the folder, making it where there is none", async () => {
    const into = join(out, 'covers', 'here');
    const fetch = fakeFetch({
      [IMAGE(4597095)]: () => sizes('https://cf.geekdo.com/lc.jpg'),
      'https://cf.geekdo.com/lc.jpg': () => new Response('lc'),
    });
    const { convert } = fakeConvert();
    expect(await run(GAMES, ['lost-cities'], { out: into, fetch, convert })).toBe(1);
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
    expect(fetch).toHaveBeenCalledWith(IMAGE(9156909), expect.anything());
  });
});
