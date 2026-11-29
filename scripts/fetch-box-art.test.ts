// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importCollection } from '../src/__tests__/helpers/importCollection.ts';
import { testDb } from '../src/__tests__/helpers/testDb.ts';
import seed from '../data/seed.json';
import type { CollectionGame } from '../api/_db/collectionRules.ts';
import { findMagick, main, parseArgs, readGames, run, type Exec, type Game } from './fetch-box-art.ts';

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
 * ImageMagick as `magick`, answering the size of a download and of a trimmed
 * cover, and the colour along an edge; every other call (a write) prints
 * nothing, and a cover's write leaves a file. The downloads it is asked
 * about are kept, to check them.
 */
function fakeMagick(raw: string, trimmed = '0 0') {
  const downloads: { path: string; bytes: string }[] = [];
  const exec = vi.fn<Exec>((cmd, args) => {
    if (cmd !== 'magick') throw new Error(`${cmd}: not found`);
    if (args.includes('%[pixel:p{0,0}]')) return `srgb(${args.includes('north') ? '1,1,1' : '2,2,2'})`;
    if (args.at(-1)?.endsWith('.webp')) writeFileSync(args.at(-1)!, 'webp');
    if (args.at(-1) !== 'info:') return '';
    if (args[0].endsWith('.png')) return trimmed;
    const path = args[0].replace(/\[0\]$/, '');
    downloads.push({ path, bytes: readFileSync(path, 'utf8') });
    return raw;
  });
  return { exec, downloads, writes: () => exec.mock.calls.filter(([, args]) => args.at(-1)?.endsWith('.webp')) };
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

describe('findMagick', () => {
  it('prefers `magick`, then falls back to `convert`', () => {
    expect(findMagick(() => '')).toBe('magick');
    const exec = vi.fn<Exec>((cmd) => {
      if (cmd === 'magick') throw new Error('not found');
      return '';
    });
    expect(findMagick(exec)).toBe('convert');
    expect(exec).toHaveBeenCalledWith('convert', ['-version'], { stdio: 'ignore' });
  });

  it('fails when neither is on the PATH', () => {
    expect(() =>
      findMagick(() => {
        throw new Error('not found');
      }),
    ).toThrow('ImageMagick is needed: neither `magick` nor `convert` is on the PATH');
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
    await expect(go(['catan', 'lost-cities', 'nope', 'seafarers'], { fetch, exec: () => '' })).rejects.toThrow(
      'not in the database: nope, seafarers',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("cuts a pinned cover's centred square, downloading it once", async () => {
    const fetch = fakeFetch({
      [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
      'https://cf.geekdo.com/catan.jpg': () => new Response('catan bytes'),
    });
    const magick = fakeMagick('1000 800');
    expect(await go(['catan'], { fetch, exec: magick.exec })).toBe(1);
    expect(magick.downloads.map((d) => d.bytes)).toEqual(['catan bytes']);
    const file = join(out, 'catan.webp');
    expect(magick.writes()).toEqual([
      [
        'magick',
        [
          `${magick.downloads[0].path}[0]`,
          '-auto-orient',
          '-colorspace',
          'sRGB',
          '-crop',
          '1000x800+0+0',
          '+repage',
          '-crop',
          '800x800+100+0',
          '+repage',
          '-resize',
          '400x400!',
          '-strip',
          '-quality',
          '82',
          '-define',
          'webp:method=6',
          file,
        ],
      ],
    ]);
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'User-Agent': 'TheGameRoom-art-script (personal collection site)',
    });
    expect(console.log).toHaveBeenCalledWith(`Catan: image 9156909 (1000x800) -> ${file}`);
    expect(console.log).toHaveBeenLastCalledWith('1 cover written.');
    // The downloads' folder is gone.
    expect(existsSync(magick.downloads[0].path)).toBe(false);
  });

  it("keeps a tall cover's top, and cuts a pinned box first, falling back to the original size", async () => {
    const fetch = fakeFetch({
      [IMAGE(6973671)]: () => sizes('https://cf.geekdo.com/azul.jpg'),
      'https://cf.geekdo.com/azul.jpg': () => new Response('azul'),
      [IMAGE(7416519)]: () => json({ images: { original: { url: 'https://cf.geekdo.com/7w.png' } } }),
      'https://cf.geekdo.com/7w.png': () => new Response('7w'),
    });
    const magick = fakeMagick('600 1000');
    expect(await go(['azul', '7-wonders'], { fetch, exec: magick.exec })).toBe(2);
    const [azul, wonders] = magick.writes().map(([, args]) => args);
    // 0.2 of the way down a 400 px overhang.
    expect(azul.slice(5, 9)).toEqual(['600x1000+0+0', '+repage', '-crop', '600x600+0+80']);
    // box [0.036, 0.032, 0.928, 0.936] of 600x1000.
    expect(wonders.slice(5, 9)).toEqual(['557x936+22+32', '+repage', '-crop', '557x557+0+76']);
    expect(wonders.at(-1)).toBe(join(out, '7-wonders.webp'));
    expect(console.log).toHaveBeenLastCalledWith('2 covers written.');
  });

  it("fits a wide cover on bands of its edges' colours", async () => {
    const fetch = fakeFetch({
      [IMAGE(2691976)]: () => sizes('https://cf.geekdo.com/ek.jpg'),
      'https://cf.geekdo.com/ek.jpg': () => new Response('ek'),
    });
    const magick = fakeMagick('1200 700', '800 400');
    await go(['exploding-kittens'], { fetch, exec: magick.exec });
    const edges = magick.exec.mock.calls.filter(([, args]) => args.includes('%[pixel:p{0,0}]'));
    // A 3 px strip 2% of the height in from each edge.
    expect(edges.map(([, args]) => args.slice(1, 5))).toEqual([
      ['-gravity', 'north', '-crop', '800x3+0+8'],
      ['-gravity', 'south', '-crop', '800x3+0+8'],
    ]);
    const [[, compose]] = magick.writes();
    expect(compose.slice(0, 7)).toEqual([
      '-size',
      '400x200',
      'xc:srgb(1,1,1)',
      '-size',
      '400x200',
      'xc:srgb(2,2,2)',
      '-append',
    ]);
  });

  it('fits a tall cover beside bands of its pinned colour', async () => {
    const fetch = fakeFetch({
      [IMAGE(9629120)]: () => sizes('https://cf.geekdo.com/dcc.jpg'),
      'https://cf.geekdo.com/dcc.jpg': () => new Response('dcc'),
    });
    const magick = fakeMagick('1000 1000', '300 600');
    await go(['dungeon-crawler-carl-rpg-starter-set'], { fetch, exec: magick.exec });
    expect(magick.exec.mock.calls.some(([, args]) => args.includes('%[pixel:p{0,0}]'))).toBe(false);
    // The box [0, 0, 0.775, 1] is cut before the trim.
    const trim = magick.exec.mock.calls.find(([, args]) => args.includes('-trim'));
    expect(trim?.[1].slice(5, 7)).toEqual(['775x1000+0+0', '+repage']);
    const [[, compose]] = magick.writes();
    expect(compose.slice(0, 7)).toEqual([
      '-size',
      '200x400',
      'xc:#ffffff',
      '-size',
      '200x400',
      'xc:#ffffff',
      '+append',
    ]);
  });

  it('leaves a kept cover, and one with neither a pin nor an id, as they are', async () => {
    const fetch = fakeFetch({});
    const magick = fakeMagick('0 0');
    expect(await go(['analyze-me', 'homemade'], { fetch, exec: magick.exec })).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(magick.writes()).toEqual([]);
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
    const magick = fakeMagick('500 500');
    expect(await go(['mystery'], { fetch, exec: magick.exec })).toBe(1);
    expect(console.warn).toHaveBeenCalledWith(
      'Mystery: not in COVERS, using its main image 4242; check it is a flat front cover and pin it',
    );
  });

  it('keeps the art on disk where BGG has no image for it', async () => {
    const magick = fakeMagick('500 500');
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
      expect(await go(['mystery'], { fetch: fakeFetch(answers), exec: magick.exec })).toBe(0);
      expect(console.warn).toHaveBeenLastCalledWith(warning);
    }
    expect(magick.writes()).toEqual([]);
  });

  it('stops at a rate limit or a challenge page, keeping what it wrote', async () => {
    for (const code of [429, 403]) {
      const fetch = fakeFetch({
        [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
        'https://cf.geekdo.com/catan.jpg': () => new Response('catan'),
        [IMAGE(6973671)]: () => status(code),
      });
      expect(await go(['catan', 'azul', '7-wonders'], { fetch, exec: fakeMagick('10 10').exec })).toBe(1);
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(console.error).toHaveBeenLastCalledWith(
        `BoardGameGeek answered ${code} for ${IMAGE(6973671)}; stopping, re-run later for the rest.`,
      );
      expect(console.log).toHaveBeenLastCalledWith('1 cover written.');
    }
  });

  it('stops when BGG stalls, before answering or partway through its answer', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.reject(new DOMException('timed out', 'TimeoutError')));
    expect(await go(['catan'], { fetch, exec: fakeMagick('10 10').exec })).toBe(0);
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
    expect(await go(['catan'], { fetch: partway, exec: fakeMagick('10 10').exec })).toBe(0);
    expect(console.error).toHaveBeenLastCalledWith(
      'BoardGameGeek stopped answering for https://cf.geekdo.com/catan.jpg; stopping, re-run later for the rest.',
    );
  });

  it('fails on any other error, still clearing its downloads and keeping what it wrote', async () => {
    const fetch = fakeFetch({
      [IMAGE(9156909)]: () => sizes('https://cf.geekdo.com/catan.jpg'),
      'https://cf.geekdo.com/catan.jpg': () => new Response('catan'),
      [IMAGE(6973671)]: () => Promise.reject(new TypeError('fetch failed')),
    });
    const magick = fakeMagick('10 10');
    await expect(go(['catan', 'azul'], { fetch, exec: magick.exec })).rejects.toThrow('fetch failed');
    expect(existsSync(magick.downloads[0].path)).toBe(false);
    expect(readdirSync(out)).toEqual(['catan.webp']);
  });

  it("writes a game's cover as <id>.webp in the folder, making it where there is none", async () => {
    const into = join(out, 'covers', 'here');
    const fetch = fakeFetch({
      [IMAGE(4597095)]: () => sizes('https://cf.geekdo.com/lc.jpg'),
      'https://cf.geekdo.com/lc.jpg': () => new Response('lc'),
    });
    const magick = fakeMagick('1000 1000');
    expect(await run(GAMES, ['lost-cities'], { out: into, fetch, exec: magick.exec })).toBe(1);
    expect(magick.writes()[0][1].at(-1)).toBe(join(into, 'lost-cities.webp'));
    expect(readdirSync(into)).toEqual(['lost-cities.webp']);
  });

  it('writes nothing when a run is stopped at its first game, but still makes the folder', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.resolve(status(429)));
    expect(await go(['lost-cities'], { fetch, exec: fakeMagick('10 10').exec })).toBe(0);
    expect(readdirSync(out)).toEqual([]);
  });

  it('goes through every game when given none', async () => {
    const fetch = vi.fn<Fetch>(() => Promise.resolve(status(429)));
    await go([], { fetch, exec: fakeMagick('10 10').exec });
    // Catan is first, and stops the run.
    expect(fetch).toHaveBeenCalledWith(IMAGE(9156909), expect.anything());
  });
});
