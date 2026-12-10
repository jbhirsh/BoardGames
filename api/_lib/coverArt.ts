// How a box cover becomes the site's box art: a square webp, ART_SIZE a side
// at ART_QUALITY, its metadata stripped. One cut for every picture, so the
// collection's covers (scripts/fetch-box-art.ts, with its pinned crops) and a
// game's moved off the wishlist (api/_lib/boxArt.ts, at the move) come out
// the same. Either the largest square inside the cover, placed by `focus`
// along its longer side, or (`fit`) the whole cover, trimmed of white margins
// and centred on two bands of the colour along the edges it doesn't reach.
// Or (`place`) exactly as the owner framed it in the picker: the cover scaled
// by `zoom` and moved by `x` and `y` inside the square, trimmed of nothing, on
// a border of the colour of the cover's own outer ring (placement()).
//
// The image library is sharp (libvips), handed in by the caller rather than
// imported: the API loads it only on a move that needs it (api/_api.ts), as
// it is a native library a cold start shouldn't pay for, and the script
// imports it itself. This module imports nothing of the app's own, so the
// script loads it with Node.

import type Sharp from 'sharp';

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
 * Where a `width` x `height` cover sits in a `square` x `square` frame at
 * `place`, in the frame's pixels: the scaled cover's size and the position of
 * its top left corner (negative on an axis it overflows).
 *
 * The rule the picker's preview follows too (src/utils/boxArtPlacement.ts
 * writes it again; a test holds the two together): the fill scale is the
 * larger of square/width and square/height, the fit scale the smaller; the
 * scale runs from fit (zoom 0) to fill (0.5) to twice fill (1). On an axis
 * where the cover is larger than the square, x (or y) moves it, -(size -
 * square) of it at 1; on a smaller axis the cover is centred and x (or y)
 * is ignored. A cover within 3% of square never zooms past fill.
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

/**
 * The square a cover is cut to, from a `width` x `height` picture: the
 * largest square inside it, placed along the longer side at `focus`. By
 * default the centre, or 0.2 on a tall cover so a title along the top
 * survives.
 */
export function coverSquare(width: number, height: number, focus?: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  const at = focus ?? (height > width * 1.15 ? 0.2 : 0.5);
  return { x: Math.round((width - side) * at), y: Math.round((height - side) * at), side };
}

type Raw = { data: Buffer; info: { width: number; height: number; channels: 1 | 2 | 3 | 4 } };

/**
 * The mean colour of a strip of a picture's raw pixels, as sharp takes a
 * colour; read here, as sharp's stats() reads its input whole, not a part
 * extracted from it.
 */
function meanColour(
  { data, info }: Raw,
  strip: { left: number; top: number; width: number; height: number },
): { r: number; g: number; b: number } {
  const sums = [0, 0, 0];
  for (let y = strip.top; y < strip.top + strip.height; y++) {
    for (let x = strip.left; x < strip.left + strip.width; x++) {
      const at = (y * info.width + x) * info.channels;
      for (const c of sums.keys()) sums[c]! += data[at + c]!;
    }
  }
  const [r, g, b] = sums.map((sum) => Math.round(sum / (strip.width * strip.height)));
  return { r: r!, g: g!, b: b! };
}

/**
 * Cuts `bytes` (any picture sharp reads; the first frame of an animated one)
 * as `cut` says. Throws sharp's own error for bytes that aren't a picture.
 */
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
    // Each band takes the mean colour of a 3 px strip just inside its edge,
    // clear of a scan's outline or shadow.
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
    out = await sharp({ create: { width: ART_SIZE, height: ART_SIZE, channels: 3, background: first! } })
      .composite([
        {
          input: { create: { ...half, channels: 3, background: second! } },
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
 * The colour of a box art's outer edge as `#rrggbb`: the most common colour
 * among its outer RING pixels (the border the cut gave it), not their mean,
 * which blends a purple box with its cream trim into a pink the art never
 * has. Pixels are bucketed to 4 levels a channel; the biggest bucket's average
 * is the answer; an edge with no hue (white, grey, black) gives way to the
 * picture's most common colourful one. Read from the stored picture, so one
 * reading serves every cut.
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
      const [r, g, b] = [0, 1, 2].map((c) => data[at + (channels < 3 ? 0 : c)]!) as [number, number, number];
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
  // A white, grey or black edge has no hue to turn: take the picture's most common colourful one instead, when it has any to speak of.
  const neutral = spread(top.r / top.n, top.g / top.n, top.b / top.n) < NEUTRAL;
  return neutral && colourfulPixels >= (width * height) / 100 ? hex(biggest(colourful)) : hex(top);
}
