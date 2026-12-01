// How a box cover becomes the site's box art: a square webp, ART_SIZE a side
// at ART_QUALITY, its metadata stripped. One cut for every picture, so the
// collection's covers (scripts/fetch-box-art.ts, with its pinned crops) and a
// game's moved off the wishlist (api/_lib/boxArt.ts, at the move) come out
// the same. Either the largest square inside the cover, placed by `focus`
// along its longer side, or (`fit`) the whole cover, trimmed of white margins
// and centred on two bands of the colour along the edges it doesn't reach.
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
}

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
      // Grey (one or two channels) is the same value in each.
      for (let c = 0; c < 3; c++) sums[c]! += data[at + (info.channels < 3 ? 0 : c)]!;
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
  if (cut.fit) {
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
