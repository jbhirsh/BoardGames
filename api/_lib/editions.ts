// The covers the owner may pick a game's box art from (#408): the English
// editions BoardGameGeek lists for it. Its gallery of box fronts can't be
// reached from a server (its list address answers 404 to CI and to a Vercel
// function), but the XML API's `thing?id=…&versions=1`, with the token the
// lookups already use, lists each edition with its picture, name, year and
// `<link type="language">` lines.
//
// A cover is offered when its edition lists English and has a picture on
// BoardGameGeek's image host (BGG_IMG_RE); two editions with one picture are
// one cover. The game's own main image comes first, then the oldest edition
// first, at most COVERS_MAX. The picker sends back only an `imageId`, and the
// server asks this again and refuses one that isn't in the answer
// (api/_resolvers/suggestions.ts), so the download address is always one the
// answer itself listed (boxArt.ts's locateArt).
//
// Only the `<versions>` block is read (not parseThing's whole-item rules),
// the answer is capped in bytes, and one request is made within the caller's
// signal: no pause or retry but an immediate one for BoardGameGeek's 202
// ("queued"). The parts are pure so tests read them; `fetchCovers` is the
// one outside call.

import { BGG_IMG_RE } from './bgg.js';
import { decodeEntities } from './bggSite.js';
import { pictureId } from './boxArt.js';

/** The most covers offered. */
export const COVERS_MAX = 40;
/** The largest answer read: Catan's 148 editions are about 300 kB. */
export const VERSIONS_MAX_BYTES = 2 * 1024 * 1024;
const BASE = 'https://boardgamegeek.com/xmlapi2';

/** One cover the picker offers. */
export interface Cover {
  /** BoardGameGeek's image id: the `pic<id>` of the edition's picture. */
  imageId: number;
  /** The edition's thumbnail, on BoardGameGeek's image host. */
  thumbnail: string;
  /** The edition's full-size picture, on BoardGameGeek's image host: where a pick's art is downloaded from. */
  image: string;
  name: string;
  year?: number;
  /** The game's own main image, which comes first. */
  main: boolean;
}

export type CoversResult =
  | { outcome: 'found'; covers: Cover[] }
  | { outcome: 'none' }
  | { outcome: 'no-token' }
  | { outcome: 'refused'; status: number }
  | { outcome: 'unavailable'; cause?: unknown };

// Written out, never built from a name: a pattern made from an argument is a ReDoS risk Semgrep blocks.
const ELEMENT = {
  image: /<image>\s*([^<]*?)\s*<\/image>/,
  thumbnail: /<thumbnail>\s*([^<]*?)\s*<\/thumbnail>/,
};
const ATTRIBUTE = { type: /\btype="([^"]*)"/, value: /\bvalue="([^"]*)"/ };
const text = (xml: string, tag: keyof typeof ELEMENT): string => decodeEntities(ELEMENT[tag].exec(xml)?.[1] ?? '');
const attrOf = (tag: string, name: keyof typeof ATTRIBUTE): string | undefined => ATTRIBUTE[name].exec(tag)?.[1];

/** The editions in a `thing?versions=1` answer, each as its own fields. */
export function parseEditions(
  xml: string,
): { name: string; year?: number; english: boolean; image: string; thumbnail: string }[] {
  const block = /<versions>([\s\S]*?)<\/versions>/.exec(xml)?.[1] ?? '';
  return (block.match(/<item\b[\s\S]*?<\/item>/g) ?? []).map((item) => {
    const nameTag = item.match(/<name\b[^>]*>/g)?.[0];
    const year = Number(/<yearpublished\b[^>]*value="(\d+)"/.exec(item)?.[1]) || undefined;
    const languages = (item.match(/<link\b[^>]*>/g) ?? [])
      .filter((tag) => attrOf(tag, 'type') === 'language')
      .map((tag) => decodeEntities(attrOf(tag, 'value') ?? ''));
    return {
      name: nameTag ? decodeEntities(attrOf(nameTag, 'value') ?? '') : '',
      ...(year === undefined ? {} : { year }),
      english: languages.includes('English'),
      image: text(item, 'image'),
      thumbnail: text(item, 'thumbnail'),
    };
  });
}

/** The game's own main picture's id, from the answer's top level (before its editions). */
export function mainImageId(xml: string): number | null {
  const top = xml.split('<versions>')[0] ?? '';
  const image = text(top, 'image');
  return pictureId(image);
}

/**
 * The covers to offer from an answer: English editions with a picture,
 * repeats removed (the first edition with a picture keeps it), the main
 * image's first, then the oldest first (no year last), at most COVERS_MAX.
 */
export function selectCovers(xml: string): Cover[] {
  const main = mainImageId(xml);
  const seen = new Set<number>();
  const covers: Cover[] = [];
  for (const edition of parseEditions(xml)) {
    if (!edition.english) continue;
    const imageId = pictureId(edition.image);
    if (imageId === null || seen.has(imageId)) continue;
    seen.add(imageId);
    const thumbnail = BGG_IMG_RE.test(edition.thumbnail) ? edition.thumbnail : edition.image;
    covers.push({
      imageId,
      thumbnail,
      image: edition.image,
      name: edition.name,
      ...(edition.year === undefined ? {} : { year: edition.year }),
      main: imageId === main,
    });
  }
  const rank = (c: Cover) => (c.imageId === main ? -Infinity : (c.year ?? Infinity));
  return covers.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1)).slice(0, COVERS_MAX);
}

/** Reads a body as text, refusing it once it passes `max` bytes. */
async function readText(res: Response, max: number): Promise<string | null> {
  if (Number(res.headers.get('content-length')) > max || res.body === null) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * The covers BoardGameGeek lists for game `bggId`, within `signal`, saying
 * why when it offers none: `none` (a game with no English edition with a
 * picture), `no-token`, `refused` (401 or 403), or `unavailable` (an error
 * status, no answer in time, a 202 that stayed one, or an answer too large).
 */
export async function fetchCovers(
  bggId: number,
  token: string | undefined,
  request: typeof fetch,
  signal: AbortSignal,
): Promise<CoversResult> {
  if (!token) return { outcome: 'no-token' };
  try {
    const ask = () =>
      request(`${BASE}/thing?id=${bggId}&versions=1`, {
        signal,
        redirect: 'error',
        headers: { Authorization: `Bearer ${token}` },
      });
    let res = await ask();
    // BoardGameGeek's 202 means "queued": ask once more at once, and take whatever that answers.
    if (res.status === 202) {
      await res.body?.cancel();
      res = await ask();
    }
    if (res.status === 401 || res.status === 403) {
      await res.body?.cancel();
      return { outcome: 'refused', status: res.status };
    }
    if (res.status !== 200) {
      await res.body?.cancel();
      return { outcome: 'unavailable' };
    }
    const xml = await readText(res, VERSIONS_MAX_BYTES);
    if (xml === null) return { outcome: 'unavailable' };
    const covers = selectCovers(xml);
    return covers.length === 0 ? { outcome: 'none' } : { outcome: 'found', covers };
  } catch (cause) {
    return { outcome: 'unavailable', cause };
  }
}
