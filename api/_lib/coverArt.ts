// Box art: a square webp (ART_SIZE, ART_QUALITY, metadata stripped), one cut for script and
// move. It takes the largest square placed by `focus`, the whole cover on edge-colored bands
// (`fit`), or the owner's framing (`place`).
//
// sharp is handed in: a native library cold starts shouldn't pay for. No app imports.

import type Sharp from 'sharp';
import { must } from '../../shared/must.ts';

/** The side of a box art's square, in pixels. */
export const ART_SIZE = 400;
/** Its webp quality. */
const ART_QUALITY = 82;

/** The largest picture read, in pixels: BoardGameGeek's originals are well under it; a decompression bomb isn't. */
const MAX_PIXELS = 40_000_000;
/** How far from white a margin's pixel may be and still be trimmed, as ImageMagick's 4% fuzz was. */
const TRIM_THRESHOLD = 10;

/** How to cut one cover: the script's pinned picks, or none for the default. */
export interface CoverCut {
  /** Cut to this box first: left, top, width, height as fractions of the picture. */
  box?: [number, number, number, number];
  /** Where the square sits along the longer side, from 0 (top or left) to 1 (bottom or right). */
  focus?: number;
  /** Show the whole cover instead, on bands of its edges' colour, or of `pad`. */
  fit?: boolean;
  pad?: string;
  /** The owner's framing (BoxArtPlace): the cover alone is cut, as placed; `box`, `focus`, `fit` and `pad` are ignored. */
  place?: BoxArtPlace;
}

/** How the owner framed a cover in the square: zoom and where, each from 0 to 1. */
export interface BoxArtPlace {
  /** 0 shows the whole cover inside the square, 0.5 fills it, 1 is twice that. */
  zoom: number;
  /** Where the scaled cover sits along an axis it overflows, from 0 (its start shows) to 1 (its end). */
  x: number;
  y: number;
}

/** A cover within this of square (width/height off 1 by at most it) zooms out only. */
const SQUARE_TOLERANCE = 0.03;
/** The ring, in pixels, whose mean colour is the border. */
const RING = 3;

/**
 * Where a cover sits in the square at `place`. Zoom runs fit (0), fill (0.5), twice fill (1).
 * x/y move only oversized axes; near-square covers never zoom past fill.
 * src/utils/boxArtPlacement.ts repeats this.
 */
// jscpd:ignore-start: written twice on purpose; `api` and `src` can't import each other, and a test holds the copies together.
export function placement(
  width: number,
  height: number,
  place: BoxArtPlace,
  square: number,
): { width: number; height: number; left: number; top: number } {
  const fill = Math.max(square / width, square / height);
  const fit = Math.min(square / width, square / height);
  const nearSquare = Math.abs(width / height - 1) <= SQUARE_TOLERANCE;
  const zoom = nearSquare ? Math.min(place.zoom, 0.5) : place.zoom;
  const scale = zoom <= 0.5 ? fit + (fill - fit) * zoom * 2 : fill * (1 + (zoom - 0.5) * 2);
  const w = width * scale;
  const h = height * scale;
  const along = (size: number, at: number) => (size > square ? -(size - square) * at : (square - size) / 2);
  return { width: w, height: h, left: along(w, place.x), top: along(h, place.y) };
}
// jscpd:ignore-end

/** The cut art, and the size of the picture it was cut from. */
export interface CutCover {
  webp: Uint8Array;
  width: number;
  height: number;
}

/** The largest square inside the picture at `focus` on its longer side: center, or 0.2 on tall ones for titles. */
export function coverSquare(width: number, height: number, focus?: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  const at = focus ?? (height > width * 1.15 ? 0.2 : 0.5);
  return { x: Math.round((width - side) * at), y: Math.round((height - side) * at), side };
}

type Raw = { data: Buffer; info: { width: number; height: number; channels: 1 | 2 | 3 | 4 } };

/** The mean color of a raw strip, computed here as sharp's stats() reads the whole input. */
function meanColour(
  { data, info }: Raw,
  strip: { left: number; top: number; width: number; height: number },
): { r: number; g: number; b: number } {
  const sums = [0, 0, 0];
  for (let y = strip.top; y < strip.top + strip.height; y++) {
    for (let x = strip.left; x < strip.left + strip.width; x++) {
      const at = (y * info.width + x) * info.channels;
      for (const c of sums.keys()) sums[c] = must(sums[c]) + must(data[at + c]);
    }
  }
  const [r, g, b] = sums.map((sum) => Math.round(sum / (strip.width * strip.height)));
  return { r: must(r), g: must(g), b: must(b) };
}

/** Cuts `bytes` (an animation's first frame) as `cut` says; throws sharp's error for non-pictures. */
export async function cutCover(bytes: Uint8Array, cut: CoverCut, sharp: typeof Sharp): Promise<CutCover> {
  // Turned upright and in sRGB once, then cut from the raw pixels.
  const { data, info } = await sharp(bytes, { pages: 1, limitInputPixels: MAX_PIXELS })
    .autoOrient()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
  const [bl, bt, bw, bh] = cut.box ?? [0, 0, 1, 1];
  const box = {
    left: Math.round(bl * info.width),
    top: Math.round(bt * info.height),
    width: Math.round(bw * info.width),
    height: Math.round(bh * info.height),
  };
  const webp = { quality: ART_QUALITY, effort: 6 };

  let out: Buffer;
  if (cut.place) {
    // The whole picture, flattened onto white (a transparent cover), as the
    // owner framed it: nothing trimmed.
    const flat = await sharp(data, raw).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
    const ring = Math.max(1, Math.min(RING, Math.floor(Math.min(info.width, info.height) / 2)));
    const strips = [
      { left: 0, top: 0, width: info.width, height: ring },
      { left: 0, top: info.height - ring, width: info.width, height: ring },
      { left: 0, top: ring, width: ring, height: info.height - 2 * ring },
      { left: info.width - ring, top: ring, width: ring, height: info.height - 2 * ring },
    ].filter((strip) => strip.height > 0);
    const colours = strips.map((strip) => ({ strip, ...meanColour(flat, strip) }));
    const area = colours.reduce((sum, { strip }) => sum + strip.width * strip.height, 0);
    const mean = (c: 'r' | 'g' | 'b') =>
      Math.round(colours.reduce((sum, item) => sum + item[c] * item.strip.width * item.strip.height, 0) / area);
    const at = placement(info.width, info.height, cut.place, ART_SIZE);
    const w = Math.max(1, Math.round(at.width));
    const h = Math.max(1, Math.round(at.height));
    const left = Math.round(at.left);
    const top = Math.round(at.top);
    // Only the part of the scaled cover inside the square is kept.
    const cropLeft = Math.max(0, -left);
    const cropTop = Math.max(0, -top);
    const visible = await sharp(flat.data, { raw: flat.info })
      .resize(w, h, { fit: 'fill' })
      .extract({
        left: cropLeft,
        top: cropTop,
        width: Math.min(w, ART_SIZE),
        height: Math.min(h, ART_SIZE),
      })
      .png()
      .toBuffer();
    out = await sharp({
      create: {
        width: ART_SIZE,
        height: ART_SIZE,
        channels: 3,
        background: { r: mean('r'), g: mean('g'), b: mean('b') },
      },
    })
      .composite([{ input: visible, left: Math.max(0, left), top: Math.max(0, top) }])
      .webp(webp)
      .toBuffer();
  } else if (cut.fit) {
    // In two steps: in one pipeline sharp trims before it extracts.
    const boxed = await sharp(data, raw).extract(box).raw().toBuffer({ resolveWithObject: true });
    const trimmed = (await sharp(boxed.data, { raw: boxed.info })
      .trim({ background: '#ffffff', threshold: TRIM_THRESHOLD })
      .raw()
      .toBuffer({ resolveWithObject: true })) as Raw;
    const { width: tw, height: th } = trimmed.info;
    const wide = tw >= th;
    // Bands take the mean of a 3 px strip just inside the edge, clear of scan outlines and shadows.
    const inset = Math.round((wide ? th : tw) * 0.02);
    const edges = wide
      ? [
          { left: 0, top: inset, width: tw, height: 3 },
          { left: 0, top: th - 3 - inset, width: tw, height: 3 },
        ]
      : [
          { left: inset, top: 0, width: 3, height: th },
          { left: tw - 3 - inset, top: 0, width: 3, height: th },
        ];
    const [first, second] = edges.map((strip) => cut.pad ?? meanColour(trimmed, strip));
    const half = wide ? { width: ART_SIZE, height: ART_SIZE / 2 } : { width: ART_SIZE / 2, height: ART_SIZE };
    const cover = await sharp(trimmed.data, { raw: trimmed.info })
      .resize(ART_SIZE, ART_SIZE, { fit: 'inside' })
      .png()
      .toBuffer();
    out = await sharp({ create: { width: ART_SIZE, height: ART_SIZE, channels: 3, background: must(first) } })
      .composite([
        {
          input: { create: { ...half, channels: 3, background: must(second) } },
          left: wide ? 0 : ART_SIZE / 2,
          top: wide ? ART_SIZE / 2 : 0,
        },
        { input: cover, gravity: 'centre' },
      ])
      .webp(webp)
      .toBuffer();
  } else {
    const { x, y, side } = coverSquare(box.width, box.height, cut.focus);
    out = await sharp(data, raw)
      .extract({ left: box.left + x, top: box.top + y, width: side, height: side })
      .resize(ART_SIZE, ART_SIZE)
      .webp(webp)
      .toBuffer();
  }
  return { webp: new Uint8Array(out), width: info.width, height: info.height };
}

/** How far apart a colour's strongest and weakest channels are: near 0 for white, grey and black. */
const spread = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b);
/** Below this spread an edge counts as having no hue; at or above this one a pixel counts as colourful. */
const NEUTRAL = 40;
const COLOURFUL = 60;

/**
 * The art's edge color: the most common in its outer RING pixels, not the mean (purple plus
 * cream makes pink). A hueless edge yields the picture's commonest colorful one.
 */
export async function edgeColour(bytes: Uint8Array, sharp: typeof Sharp): Promise<string> {
  const { data, info } = await sharp(bytes, { limitInputPixels: MAX_PIXELS })
    .flatten({ background: '#ffffff' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const ring = Math.max(1, Math.min(RING, Math.floor(Math.min(width, height) / 2)));
  type Bucket = { n: number; r: number; g: number; b: number };
  const edge = new Map<number, Bucket>();
  const colourful = new Map<number, Bucket>();
  let colourfulPixels = 0;
  const add = (buckets: Map<number, Bucket>, r: number, g: number, b: number) => {
    const key = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bucket.n++;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  };
  for (let y = 0; y < height; y++) {
    const inBand = y < ring || y >= height - ring;
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * channels;
      const [r, g, b] = [0, 1, 2].map((c) => must(data[at + (channels < 3 ? 0 : c)])) as [number, number, number];
      if (inBand || x < ring || x >= width - ring) add(edge, r, g, b);
      if (spread(r, g, b) >= COLOURFUL) {
        colourfulPixels++;
        add(colourful, r, g, b);
      }
    }
  }
  const biggest = (buckets: Map<number, Bucket>) =>
    [...buckets.values()].reduce((best, bucket) => (bucket.n > best.n ? bucket : best));
  const hex = (top: Bucket) =>
    `#${[top.r, top.g, top.b]
      .map((sum) =>
        Math.round(sum / top.n)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  const top = biggest(edge);
  // White, grey or black has no hue: use the commonest colorful color, if any.
  const neutral = spread(top.r / top.n, top.g / top.n, top.b / top.n) < NEUTRAL;
  return neutral && colourfulPixels >= (width * height) / 100 ? hex(biggest(colourful)) : hex(top);
}
