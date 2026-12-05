// @vitest-environment node
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { ART_SIZE, coverSquare, cutCover } from '../../api/_lib/coverArt';

// The one cut for every box art, the box-art script's and a move's, with the
// real sharp on small made-up pictures: each is painted in bands of colour, so
// where the cut fell shows in the colours the art keeps.

type Rgb = [number, number, number];
const GREEN: Rgb = [0, 200, 0];
const BLUE: Rgb = [0, 0, 220];
const RED: Rgb = [220, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/** A `width` x `height` PNG coloured pixel by pixel by `paint`. */
async function picture(width: number, height: number, paint: (x: number, y: number) => Rgb): Promise<Uint8Array> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 3);
  return new Uint8Array(
    await sharp(data, { raw: { width, height, channels: 3 } })
      .png()
      .toBuffer(),
  );
}

/** The colour at (x, y) of the art. */
async function at(webp: Uint8Array, x: number, y: number): Promise<Rgb> {
  const { data } = await sharp(webp).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * ART_SIZE + x) * 3;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
}

/** Whether two colours are near alike, as a lossy webp keeps them. */
const near = (a: Rgb, b: Rgb) => a.every((v, i) => Math.abs(v - b[i]!) < 40);

/** The art's colours at its top, middle and bottom (or left, middle and right), down its centre line. */
async function line(webp: Uint8Array, across = false): Promise<Rgb[]> {
  const points = [6, ART_SIZE / 2, ART_SIZE - 7];
  return Promise.all(points.map((p) => (across ? at(webp, p, ART_SIZE / 2) : at(webp, ART_SIZE / 2, p))));
}

const expectColours = (got: Rgb[], want: Rgb[]) =>
  expect(got.map((c, i) => near(c, want[i]!))).toEqual(want.map(() => true));

describe('coverSquare', () => {
  it('centres the square on a wide cover, and on a nearly square tall one', () => {
    expect(coverSquare(1000, 800)).toEqual({ x: 100, y: 0, side: 800 });
    expect(coverSquare(1000, 1100)).toEqual({ x: 0, y: 50, side: 1000 });
  });

  it('keeps the top of a tall cover, unless a focus says where', () => {
    expect(coverSquare(600, 1000)).toEqual({ x: 0, y: 80, side: 600 });
    expect(coverSquare(600, 1000, 1)).toEqual({ x: 0, y: 400, side: 600 });
  });
});

describe('cutCover', () => {
  it('cuts the centred square of a wide cover into a square webp, saying its size', async () => {
    const wide = await picture(100, 80, (x) => (x < 10 ? GREEN : x < 90 ? BLUE : RED));
    const { webp, width, height } = await cutCover(wide, {}, sharp);
    const meta = await sharp(webp).metadata();
    expect([meta.format, meta.width, meta.height, width, height]).toEqual(['webp', ART_SIZE, ART_SIZE, 100, 80]);
    expectColours(await line(webp, true), [BLUE, BLUE, BLUE]);
  });

  it("keeps a tall cover's top, or where its focus says", async () => {
    // coverSquare(40, 100) is y 12 to 52; with focus 1, y 60 to 100.
    const tall = await picture(40, 100, (_x, y) => (y < 12 || (y >= 52 && y < 60) ? GREEN : y < 52 ? BLUE : RED));
    expectColours(await line((await cutCover(tall, {}, sharp)).webp), [BLUE, BLUE, BLUE]);
    expectColours(await line((await cutCover(tall, { focus: 1 }, sharp)).webp), [RED, RED, RED]);
  });

  it('cuts a pinned box first', async () => {
    const halves = await picture(100, 50, (x) => (x < 50 ? RED : BLUE));
    expectColours(await line((await cutCover(halves, { box: [0.5, 0, 0.5, 1] }, sharp)).webp, true), [
      BLUE,
      BLUE,
      BLUE,
    ]);
  });

  it("fits a wide cover whole, trimmed of white, on bands of its edges' colours", async () => {
    // A white margin, then green along the top, blue in the middle, red along the bottom.
    const framed = await picture(120, 60, (x, y) =>
      x < 10 || x >= 110 || y < 10 || y >= 50 ? WHITE : y < 15 ? GREEN : y < 45 ? BLUE : RED,
    );
    const { webp } = await cutCover(framed, { fit: true }, sharp);
    // The 100 x 40 cover fills the width, 160 px tall in the middle; the bands above and below.
    expectColours(await line(webp), [GREEN, BLUE, RED]);
    expectColours(await line(webp, true), [BLUE, BLUE, BLUE]);
  });

  it('fits a tall cover beside bands of its pinned colour', async () => {
    const tall = await picture(40, 100, () => BLUE);
    const { webp } = await cutCover(tall, { fit: true, pad: '#ff0000' }, sharp);
    expectColours(await line(webp, true), [RED, BLUE, RED]);
  });

  it('turns a picture upright by its orientation, and keeps none of its metadata', async () => {
    const sideways = await sharp(await picture(40, 80, (_x, y) => (y < 40 ? RED : BLUE)))
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const { webp, width, height } = await cutCover(new Uint8Array(sideways), {}, sharp);
    // Upright it is 80 wide and 40 tall.
    expect([width, height]).toEqual([80, 40]);
    const meta = await sharp(webp).metadata();
    expect([meta.orientation, meta.exif, meta.icc]).toEqual([undefined, undefined, undefined]);
  });

  it('throws for bytes that are no picture', async () => {
    await expect(cutCover(new TextEncoder().encode('<html>no</html>'), {}, sharp)).rejects.toThrow();
  });
});

// The owner's framing (#408): the whole picture, placed by zoom, x and y, on a
// border of the cover's own outer ring, nothing trimmed.
describe('cutCover as framed by the owner', () => {
  const MAGENTA: Rgb = [255, 0, 255];
  const YELLOW: Rgb = [230, 220, 0];
  /** A 60 x 90 cover: a 3 px magenta ring, then green, blue and yellow bands from the top. */
  const cover = () =>
    picture(60, 90, (x, y) =>
      x < 3 || x >= 57 || y < 3 || y >= 87 ? MAGENTA : y < 30 ? GREEN : y < 60 ? BLUE : YELLOW,
    );
  const framed = async (place: { zoom: number; x: number; y: number }, bytes?: Uint8Array) =>
    (await cutCover(bytes ?? (await cover()), { place }, sharp)).webp;

  it('shows the whole cover at zoom 0, on a border of its ring colour', async () => {
    const webp = await framed({ zoom: 0, x: 0.5, y: 0.5 });
    expect((await sharp(webp).metadata()).width).toBe(ART_SIZE);
    // 267 px wide, centred: the border beside it is the ring's colour, the cover's top, middle and bottom bands along its middle.
    expect(near(await at(webp, 10, 200), MAGENTA)).toBe(true);
    expect(near(await at(webp, 390, 200), MAGENTA)).toBe(true);
    expectColours(await line(webp), [MAGENTA, BLUE, MAGENTA]);
    expect(near(await at(webp, 200, 60), GREEN)).toBe(true);
    expect(near(await at(webp, 200, 340), YELLOW)).toBe(true);
  });

  it('fills the square at zoom 0.5, sliding along the long side by y', async () => {
    const top = await framed({ zoom: 0.5, x: 0.5, y: 0 });
    expect(near(await at(top, 200, 100), GREEN)).toBe(true);
    expect(near(await at(top, 200, 380), BLUE)).toBe(true);
    const bottom = await framed({ zoom: 0.5, x: 0.5, y: 1 });
    expect(near(await at(bottom, 200, 100), BLUE)).toBe(true);
    expect(near(await at(bottom, 200, 370), YELLOW)).toBe(true);
  });

  it('moves along both axes at zoom 1', async () => {
    const left = await framed({ zoom: 1, x: 0, y: 0.5 });
    const middle = await framed({ zoom: 1, x: 0.5, y: 0.5 });
    // At twice fill the cover is 800 px wide: its left ring shows at x 0, its green-to-blue-to-yellow bands in the middle.
    expect(near(await at(left, 5, 200), MAGENTA)).toBe(true);
    expect(near(await at(middle, 5, 200), MAGENTA)).toBe(false);
  });

  it('keeps white margins and bands: what the owner framed is what is cut', async () => {
    const margins = await picture(60, 90, (x, y) => (y < 20 || x < 3 || x >= 57 ? WHITE : y < 60 ? BLUE : RED));
    const webp = await framed({ zoom: 0.5, x: 0.5, y: 0 }, margins);
    expect(near(await at(webp, 200, 20), WHITE)).toBe(true);
    expect(near(await at(webp, 200, 380), BLUE)).toBe(true);
  });

  it('flattens a transparent cover onto white', async () => {
    const clear = new Uint8Array(
      await sharp({ create: { width: 60, height: 90, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .png()
        .toBuffer(),
    );
    expect(near(await at(await framed({ zoom: 0, x: 0.5, y: 0.5 }, clear), 10, 200), WHITE)).toBe(true);
  });

  it('cuts a square cover whole at zoom 0.5 and zoom 0', async () => {
    const square = await picture(50, 50, (x) => (x < 25 ? RED : BLUE));
    for (const zoom of [0, 0.5]) {
      const webp = await framed({ zoom, x: 0.5, y: 0.5 }, square);
      expect([near(await at(webp, 6, 200), RED), near(await at(webp, 393, 200), BLUE)]).toEqual([true, true]);
    }
  });
});
