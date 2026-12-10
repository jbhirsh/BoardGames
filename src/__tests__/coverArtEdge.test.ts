// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { edgeColour } from '../../api/_lib/coverArt';

// The edge colour's reading, pinned pixel by pixel: how deep the ring is, which
// strips it takes, and which of its colours wins.

type Rgb = [number, number, number];
const RED: Rgb = [220, 0, 0];
const BLUE: Rgb = [0, 0, 220];
const GREEN: Rgb = [0, 200, 0];
const YELLOW: Rgb = [220, 220, 0];
const BLACK: Rgb = [0, 0, 0];

async function picture(width: number, height: number, paint: (x: number, y: number) => Rgb): Promise<Uint8Array> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 3);
  return new Uint8Array(
    await sharp(data, { raw: { width, height, channels: 3 } })
      .png()
      .toBuffer(),
  );
}

describe('edgeColour', () => {
  it('refuses a picture over the pixel limit, and takes one exactly at it', async () => {
    // A tiny PNG whose header claims the size, so the limit is the header's and no pixel is allocated.
    const claiming = async (width: number, height: number) => {
      const png = Buffer.from(await picture(1, 1, () => RED));
      png.writeUInt32BE(width, 16);
      png.writeUInt32BE(height, 20);
      png.writeUInt32BE(crc32(png.subarray(12, 29)), 29);
      return new Uint8Array(png);
    };
    await expect(edgeColour(await claiming(8001, 5000), sharp)).rejects.toThrow(/pixel limit/i);
    const atLimit = await edgeColour(await claiming(8000, 5000), sharp).catch((e: Error) => e);
    expect(atLimit).toBeInstanceOf(Error);
    expect((atLimit as Error).message).not.toMatch(/pixel limit/i);
  });

  it('reads a ring three pixels deep: the outermost pixel is outvoted by the two inside it', async () => {
    const deep = await picture(20, 30, (x, y) => {
      const d = Math.min(x, y, 19 - x, 29 - y);
      return d === 0 ? RED : d < 3 ? BLUE : GREEN;
    });
    expect(await edgeColour(deep, sharp)).toBe('#0000dc');
  });

  it('reads at least one pixel of a picture one pixel wide', async () => {
    expect(await edgeColour(await picture(1, 2, () => RED), sharp)).toBe('#dc0000');
  });

  it('reads a ring of two on a picture five wide, whose middle column is left out', async () => {
    // Its rim holds 4 columns of green and the 4 end pixels of the middle one; the middle column's other 36 stay out.
    const narrow = await picture(5, 40, (x) => (x === 2 ? RED : GREEN));
    expect(await edgeColour(narrow, sharp)).toBe('#00c800');
  });

  it('counts the last row and the last pixel of each row once, and no more', async () => {
    // Black, which has no hue, fills the whole rim: nothing past its last pixel may be added to it.
    expect(await edgeColour(await picture(8, 8, () => BLACK), sharp)).toBe('#000000');
  });

  it('does not count the first pixel of the next row among the edge', async () => {
    // 12 x 12 has a rim of 108 pixels: 55 of them are red and 53 blue, the blue ones holding the whole first column.
    const blueFrom = new Set<string>();
    for (let y = 0; y < 12; y++) blueFrom.add(`0,${y}`);
    let extra = 41;
    const inRim = (x: number, y: number) => y < 3 || y >= 9 || x < 3 || x >= 9;
    for (let y = 0; y < 12 && extra > 0; y++)
      for (let x = 1; x < 12 && extra > 0; x++)
        if (inRim(x, y)) {
          blueFrom.add(`${x},${y}`);
          extra--;
        }
    const png = await picture(12, 12, (x, y) => (inRim(x, y) ? (blueFrom.has(`${x},${y}`) ? BLUE : RED) : GREEN));
    expect(await edgeColour(png, sharp)).toBe('#dc0000');
  });

  it('takes all four strips of the rim, each only as deep as the ring', async () => {
    // Top and bottom are red, the sides blue, and the middle green; 20 x 24 gives 120 red against 108 blue.
    const wide = await picture(20, 24, (x, y) => {
      if (y < 3 || y >= 21) return RED;
      return x < 3 || x >= 17 ? BLUE : GREEN;
    });
    expect(await edgeColour(wide, sharp)).toBe('#dc0000');
    // 20 x 27 gives 120 red against 126 blue.
    const tall = await picture(20, 27, (x, y) => {
      if (y < 3 || y >= 24) return RED;
      return x < 3 || x >= 17 ? BLUE : GREEN;
    });
    expect(await edgeColour(tall, sharp)).toBe('#0000dc');
  });

  it('takes each strip on its own: dropping one would hand the win to another', async () => {
    const paint = (top: Rgb, bottom: Rgb, left: Rgb, right: Rgb) => (x: number, y: number) => {
      if (y < 3) return top;
      if (y >= 27) return bottom;
      if (x < 3) return left;
      if (x >= 17) return right;
      return GREEN;
    };
    // A 20 x 30 picture's strips are 60, 60, 72 and 72 pixels. Pairs of the same colour tell which is missing.
    expect(await edgeColour(await picture(20, 30, paint(RED, RED, BLUE, YELLOW)), sharp)).toBe('#dc0000');
    expect(await edgeColour(await picture(20, 30, paint(BLUE, YELLOW, RED, RED)), sharp)).toBe('#dc0000');
    expect(await edgeColour(await picture(20, 30, paint(RED, BLUE, YELLOW, RED)), sharp)).toBe('#dc0000');
    expect(await edgeColour(await picture(20, 30, paint(BLUE, RED, RED, YELLOW)), sharp)).toBe('#dc0000');
  });

  it('keeps the first of two equally common colours', async () => {
    const png = await picture(10, 10, (_x, y) => (y < 5 ? RED : BLUE));
    // The rim holds 30 + 24 red pixels... but the bottom half is blue: 30 + 24 against the same: red is met first.
    expect(await edgeColour(png, sharp)).toBe('#dc0000');
  });

  it('turns a hueless edge to the picture’s colour only from a hundredth of it, and from a spread of 40', async () => {
    // A 10 x 10 picture holds 100 pixels: one colourful pixel is a hundredth.
    const grey: Rgb = [100, 100, 100];
    const withOne = await picture(10, 10, (x, y) => (x === 5 && y === 5 ? RED : grey));
    expect(await edgeColour(withOne, sharp)).toBe('#dc0000');
    const none = await picture(10, 10, () => grey);
    expect(await edgeColour(none, sharp)).toBe('#646464');
    // The edge's spread is 40: still colourful enough to keep (not below 40).
    const tinted: Rgb = [100, 100, 140];
    const tintedWithOne = await picture(10, 10, (x, y) => (x === 5 && y === 5 ? RED : tinted));
    expect(await edgeColour(tintedWithOne, sharp)).toBe('#64648c');
    // A pixel's spread of 60 counts as colourful, 59 does not.
    const sixty: Rgb = [100, 100, 160];
    const fiftyNine: Rgb = [100, 100, 159];
    const wanted = await picture(10, 10, (x, y) => (x === 5 && y === 5 ? sixty : [100, 100, 100]));
    expect(await edgeColour(wanted, sharp)).toBe('#6464a0');
    const unwanted = await picture(10, 10, (x, y) => (x === 5 && y === 5 ? fiftyNine : [100, 100, 100]));
    expect(await edgeColour(unwanted, sharp)).toBe('#646464');
  });

  it('weighs a hundredth of the picture by its width times its height', async () => {
    const grey: Rgb = [100, 100, 100];
    // 20 x 5 = 100 pixels: one is a hundredth; 20 / 5 would make it a fifth.
    const wide = await picture(20, 5, (x, y) => (x === 10 && y === 2 ? RED : grey));
    expect(await edgeColour(wide, sharp)).toBe('#dc0000');
  });

  it('leaves the middle column of a picture five wide out of a ring of two', async () => {
    const [A, B, C, D, X, Z]: Rgb[] = [RED, GREEN, BLUE, YELLOW, [0, 220, 220], [220, 0, 220]];
    // Each outer column holds 39 of its colour and a pixel of Z; the middle column is X all down.
    const png = await picture(5, 40, (x, y) => {
      if (y === 20 && x !== 2) return Z;
      return [A, B, X, C, D][x]!;
    });
    // A ring of three would take the middle column in whole, 40 of X against 39 of each; of two, it holds 4.
    expect(await edgeColour(png, sharp)).toBe('#dc0000');
  });

  it('ends the rim at its third row and third column, not a fourth', async () => {
    // 20 x 24: the top and bottom strips are red (120), the sides blue (108).
    const paint = (inside: (x: number, y: number) => boolean) => (x: number, y: number) => {
      if (y < 3 || y >= 21) return RED;
      if (x < 3 || x >= 17) return BLUE;
      return inside(x, y) ? BLUE : GREEN;
    };
    // Blue on the row just inside the rim would make 122 of it, and on the column just inside 126.
    expect(
      await edgeColour(
        await picture(
          20,
          24,
          paint((_x, y) => y === 3),
        ),
        sharp,
      ),
    ).toBe('#dc0000');
    expect(
      await edgeColour(
        await picture(
          20,
          24,
          paint((x) => x === 3),
        ),
        sharp,
      ),
    ).toBe('#dc0000');
    expect(
      await edgeColour(
        await picture(
          20,
          24,
          paint((x) => x === 16),
        ),
        sharp,
      ),
    ).toBe('#dc0000');
    expect(
      await edgeColour(
        await picture(
          20,
          24,
          paint((_x, y) => y === 20),
        ),
        sharp,
      ),
    ).toBe('#dc0000');
  });

  it('wants a hundredth of a 200-pixel picture to be two colourful pixels', async () => {
    const grey: Rgb = [100, 100, 100];
    const one = await picture(20, 10, (x, y) => (x === 10 && y === 5 ? RED : grey));
    expect(await edgeColour(one, sharp)).toBe('#646464');
    const two = await picture(20, 10, (x, y) => ((x === 10 || x === 11) && y === 5 ? RED : grey));
    expect(await edgeColour(two, sharp)).toBe('#dc0000');
  });
});
