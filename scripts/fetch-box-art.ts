// Fetches square front-cover art from BoardGameGeek for every game in `games`. Writes <out>/<game id>.webp for
// `npm run upload-files -- --art <out>` (#384), which names by hash. The database is only read.
//
//   npm run box-art -- preview                      every game, from the preview database.
//   npm run box-art -- preview catan ark-nova       just these (a game's id).
//   npm run box-art -- --out covers preview         into ./covers instead of ./box-art.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import type { Env } from '../api/_db/connection.ts';
import { games as gamesTable } from '../api/_db/schema.ts';
import sharp from 'sharp';
import { cutCover, type CoverCut, type CutCover } from '../api/_lib/coverArt.ts';
import { openFor } from './db.ts';
import { must } from '../shared/must.ts';

const UA = 'TheGameRoom-art-script (personal collection site)';
const THING_URL = (bgg: number) => `https://boardgamegeek.com/xmlapi2/thing?id=${bgg}&versions=1`;
/** The pictures an XML answer lists, the game's own main image first, each by its `pic<id>`. */
function listedImages(xml: string): { main: string | undefined; byId: Map<number, string> } {
  const urls = [...xml.matchAll(/<image>([^<]*)<\/image>/g)]
    .map((m) => must(m[1]).replaceAll('&amp;', '&'))
    .filter((url) => url.startsWith('https://cf.geekdo-images.com/'));
  const byId = new Map<number, string>();
  for (const url of urls) {
    const id = Number(/\/pic(\d+)\.[A-Za-z]{3,4}$/.exec(url)?.[1]);
    if (id && !byId.has(id)) byId.set(id, url);
  }
  return { main: urls[0], byId };
}

/**
 * A pinned cover: the BGG image id (its pic<id> file name) and its CoverCut
 * (a box, or fitted on bands).
 */
interface Cover extends CoverCut {
  image: number;
}
type Entry = Cover | { keep: string };

/** A game as this script reads it: its id, its name and, where it has one, its BoardGameGeek id. */
export interface Game {
  name: string;
  slug: string;
  bgg: number | undefined;
}

/** Cuts a downloaded cover as the site's box art: cutCover, with sharp. */
export type Convert = (bytes: Uint8Array, cut: CoverCut) => Promise<CutCover>;

/** What a run reaches outside itself: the folder it writes under, the network and the image library. */
export interface Deps {
  /** The folder the covers are written to. */
  out?: string;
  /** BoardGameGeek's key for its XML API (BGG_API_TOKEN). */
  token?: string;
  fetch?: typeof fetch;
  convert?: Convert;
}

// The main image isn't always the front, so COVERS pins image and framing: a square cut, or bands. Unlisted
// games use the main image; `keep` ones stay. Keys are game ids, surviving moves.
const COVERS: Record<string, Entry> = {
  '7-wonders': { image: 7416519, box: [0.036, 0.032, 0.928, 0.936] }, // second edition, inside its printed frame
  '7-wonders-duel': { image: 2576399 },
  akropolis: { image: 6705097 },
  'analyze-me': { keep: "BGG only has the 2011 tin; this edition's box front, flattened from a product photo" },
  'ark-nova': { image: 6293412, focus: 0.9 }, // the title low
  'arkham-horror-remastered': { image: 9861848 },
  azul: { image: 6973671 },
  bananagrams: { image: 480795, box: [0.515, 0.13, 0.475, 0.85], focus: 0 }, // no box: the front of the pouch's tag
  'blood-on-the-clocktower': { image: 7009391, focus: 0.5 }, // the title low
  'bomb-busters': { image: 8303080 },
  'card-deck': { image: 1128756, box: [0.08, 0.025, 0.84, 0.93], focus: 0 }, // a generic deck: a Bicycle tuck box's front
  'cards-against-humanity': { image: 2909692, focus: 0 },
  'caroling-charades': { keep: "not on BoardGameGeek; the publisher's flat cover art" },
  cascadia: { image: 5100691 },
  catan: { image: 9156909 },
  'catan-seafarers': { image: 8828019 },
  codenames: { image: 8907965, focus: 0.1 },
  cranium: { keep: 'BGG lacks the 25th anniversary edition; its box front, flattened from a product photo' },
  decrypto: { image: 3759421, focus: 0 },
  dnup: { image: 9490614, focus: 0.5 }, // the title mid-cover
  dominion: { image: 3187001 },
  'dominion-prosperity': { image: 6849008 },
  'dominion-seaside': { image: 6654841 },
  'dungeon-crawler-carl-rpg-starter-set': { image: 9629120, box: [0, 0, 0.775, 1], fit: true, pad: '#ffffff' }, // an RPG, so no BGG game id: RPGGeek's box shot, cut to its front, kept whole
  'dungeon-crawler-carl-unstoppable': { image: 9745791, focus: 0 }, // a tall cover: keep the series title along the top
  everdell: { image: 3918905 },
  'exploding-kittens': { image: 2691976, fit: true }, // a wide box
  'exploding-kittens-board-game': { image: 9011140, fit: true }, // the English front (BGG's main image is a 3D box); its title runs edge to edge
  'far-out-questions': { keep: "not on BoardGameGeek; the publisher's flat cover art" },
  'flip-7': { image: 8780246 },
  'for-the-girls': { keep: 'BGG only has the German edition; the English box front, flattened from a product photo' },
  glyphics: { image: 8872676 },
  harmonies: { image: 8026369 },
  'herd-mentality': { image: 5509026, focus: 0 },
  'hogwarts-battle': { image: 3518231 },
  'just-one': { image: 8669313 },
  'lost-cities': { image: 4597095 },
  'love-letter': { image: 4766499, focus: 0.85 }, // sold in a clamshell: its front, around the title
  lovestruck: { image: 8308857, focus: 0 },
  'micromacro-crime-city': { image: 7632081 },
  mysterium: { image: 8625343 },
  nemesis: { image: 8211747 },
  'one-night-werewolf': { image: 8783294 },
  pandemic: { image: 1534148, focus: 0.3 }, // the heads up top, the title low
  'pandemic-legacy-season-1': { image: 2452831, focus: 0.2 }, // a wide box: the title sits left of centre
  'poetry-for-neanderthals': { image: 5702797, fit: true, pad: '#e3e2e7' }, // a wide box; its ground, not its shaded rim
  'quacks-of-quedlinburg': { image: 6137509 }, // the English edition the entry names, not 2025's Quacks
  risk: { image: 4916782, focus: 0 },
  seti: { image: 8160466 },
  'sky-team': { image: 7398904, focus: 0 },
  'sounds-fishy': { image: 6938099, focus: 0 },
  splendor: { image: 8234167, focus: 0 },
  'star-realms': { image: 1903816, focus: 0 },
  'survive-the-island': { image: 8337555 },
  suspicion: { image: 3109861, focus: 0.8 }, // the title badge sits at the right
  taboo: { image: 8361187, box: [0.012, 0.065, 0.976, 0.925] }, // below the lid's top edge
  'taco-goat-cheese-pizza': { image: 7192024, fit: true, pad: '#e2e05a' }, // the title runs top to bottom; the stripes' yellow
  'taco-vs-burrito': { image: 8691394, focus: 0 }, // the 5th anniversary edition
  'terraforming-mars': { image: 3536616 },
  'the-crew': { image: 5687013, focus: 0 },
  'the-mind': { image: 4155606, focus: 0 }, // English: BGG's main image is the German edition
  'these-cards-will-get-you-drunk': { keep: 'not on BoardGameGeek; its box front, flattened from a product photo' },
  'throw-throw-burrito': { image: 7073068, fit: true, pad: '#ebe8d4' }, // its cream ground, not its shaded rim
  'ticket-to-ride': { image: 8937637 },
  'truth-or-dare-tower': { keep: "not on BoardGameGeek; the publisher's flat cover art" },
  'two-rooms-and-a-boom': { image: 2335221 },
  uno: { image: 8204165, focus: 0 },
  wavelength: { image: 4552862 },
  wingspan: { image: 4458123 },
  wyrmspan: { image: 8894992 },
  'wyrmspan-dragon-academy': { image: 9079437, fit: true }, // a wide expansion box
  'zombie-burrito': { image: 8321601 },
};

/** Every game in the database, by id, as this script reads them. */
export async function readGames(db: LibSQLDatabase): Promise<Game[]> {
  const rows = await db.select({ id: gamesTable.id, name: gamesTable.name, bggId: gamesTable.bggId }).from(gamesTable);
  return rows
    .map((r) => ({ name: r.name, slug: r.id, bgg: r.bggId ?? undefined }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

class Stop extends Error {}

/** A request to BoardGameGeek, stopping the run on a rate limit, a challenge page or a stall. */
function getter(request: typeof fetch, token: string) {
  return async (url: string) => {
    const stalled = (e: unknown): never => {
      if ((e as Error).name === 'TimeoutError')
        throw new Stop(`BoardGameGeek stopped answering for ${url}; stopping, re-run later for the rest.`);
      throw e;
    };
    const headers: Record<string, string> = { 'User-Agent': UA };
    if (url.startsWith('https://boardgamegeek.com/')) headers.Authorization = `Bearer ${token}`;
    const r = await request(url, { headers, signal: AbortSignal.timeout(30_000) }).catch(stalled);
    if (r.status === 429 || r.status === 403)
      throw new Stop(`BoardGameGeek answered ${r.status} for ${url}; stopping, re-run later for the rest.`);
    const body = Buffer.from(await r.arrayBuffer().catch(stalled));
    return { ok: r.ok, status: r.status, body };
  };
}

interface Fetching {
  get: ReturnType<typeof getter>;
  convert: Convert;
  out: string;
}

/** The picture to cut for a game: the pinned one, else its entry's main image. Null keeps its own. */
function pictureFor(game: Game, entry: Cover | undefined, listed: ReturnType<typeof listedImages> & { main: string }) {
  if (!entry) {
    const id = Number(/\/pic(\d+)\./.exec(listed.main)?.[1]);
    console.warn(`${game.name}: not in COVERS, using its main image ${id}; check it is a flat front cover and pin it`);
    return { cover: { image: id } as Cover, url: listed.main };
  }
  const url = listed.byId.get(entry.image);
  if (url) return { cover: entry, url };
  console.warn(
    `${game.name}: pinned image ${entry.image} isn't one the XML API lists (its gallery isn't there); keeping its picture`,
  );
  return null;
}

/** Writes one game's cover; false when it keeps the picture it has. */
async function writeCover(game: Game, { get, convert, out }: Fetching): Promise<boolean> {
  const entry = COVERS[game.slug];
  if (entry && 'keep' in entry) {
    console.log(`${game.name}: keeping its picture (${entry.keep})`);
    return false;
  }
  if (!game.bgg) {
    console.warn(`${game.name}: no bgg id, so nothing to fetch from; keeping its picture`);
    return false;
  }
  const thing = await get(THING_URL(game.bgg));
  const listed = thing.ok ? listedImages(thing.body.toString('utf8')) : undefined;
  if (!listed?.main) {
    console.warn(`${game.name}: item ${game.bgg} has no main image (${thing.status}); keeping its picture`);
    return false;
  }
  const picture = pictureFor(game, entry, { ...listed, main: listed.main });
  if (!picture) return false;
  const file = await get(picture.url);
  if (!file.ok) {
    console.warn(`${game.name}: download of image ${picture.cover.image} answered ${file.status}; keeping its picture`);
    return false;
  }
  const { image, ...cut } = picture.cover;
  const { webp, width, height } = await convert(file.body, cut);
  const target = join(out, `${game.slug}.webp`);
  await writeFile(target, webp);
  console.log(`${game.name}: image ${image} (${width}x${height}) -> ${target}`);
  return true;
}

/**
 * Writes covers for `games` (or just `only`) under `out`; returns how many.
 */
export async function run(
  games: Game[],
  only: string[],
  {
    out = 'box-art',
    token = process.env.BGG_API_TOKEN,
    fetch: request = fetch,
    convert = (bytes, cut) => cutCover(bytes, cut, sharp),
  }: Deps = {},
): Promise<number> {
  if (!token) throw new Error('BGG_API_TOKEN is not set: the XML API needs it');
  // TURSO_URL/TURSO_TOKEN (recording the named environment) or DEV_DB_PATH. Cut by coverArt.ts, like moves.
  // The XML API (BGG_API_TOKEN) lacks galleries, so pin edition or main images only.
  const unknown = only.filter((slug) => !games.some((g) => g.slug === slug));
  if (unknown.length) throw new Error(`not in the database: ${unknown.join(', ')}`);

  const get = getter(request, token);
  await mkdir(out, { recursive: true });
  let written = 0;
  try {
    for (const game of games) {
      if (only.length && !only.includes(game.slug)) continue;
      if (await writeCover(game, { get, convert, out })) written++;
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(e.message);
  }
  console.log(`${written} cover${written === 1 ? '' : 's'} written.`);
  return written;
}

/** The command's own arguments: the folder, the environment (if one is named) and the game ids. */
export function parseArgs(argv: string[]): { out?: string; name?: 'preview' | 'production'; only: string[] } {
  const rest = [...argv];
  const at = rest.indexOf('--out');
  let out: string | undefined;
  if (at >= 0) {
    out = rest[at + 1];
    if (out === undefined || out.startsWith('--')) throw new Error('--out needs a folder');
    rest.splice(at, 2);
  }
  const [first, ...others] = rest;
  const name = first === 'preview' || first === 'production' ? first : undefined;
  return {
    ...(out === undefined ? {} : { out }),
    ...(name === undefined ? {} : { name }),
    only: name === undefined ? rest : others,
  };
}

/** The command: reads the games from the database and writes the covers. */
export async function main(env: Env, argv: string[]): Promise<number> {
  const { out, name, only } = parseArgs(argv);
  const { db, client } = await openFor(env, name);
  try {
    return await run(await readGames(db), only, { ...(out === undefined ? {} : { out }), token: env.BGG_API_TOKEN });
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.env, process.argv.slice(2));
