// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { READING_MAX, layout, overlap, parseReadings, snapBox, type Box } from '../../scripts/read-pictures';

// Model answers are outside input: parsing never throws and keeps only writable readings.

const box = fc
  .tuple(
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.double({ min: 0, max: 1, noNaN: true }),
  )
  .map(([a, b, c, d]): Box => [
    Math.min(a, c),
    Math.min(b, d),
    Math.min(1, Math.max(a, c) + 0.001),
    Math.min(1, Math.max(b, d) + 0.001),
  ]);

const readingList = fc
  .array(fc.record({ near: fc.string(), text: fc.string(), box }), { maxLength: 4 })
  .map((list) => JSON.stringify(list));

describe('parseReadings (property)', () => {
  it('never throws and keeps only readings with words and a box on the page', async () => {
    await fc.assert(
      // Any answer, and a list of readings with any words, so that some are kept.
      fc.property(fc.oneof(fc.string(), readingList), (raw) => {
        const read = () => parseReadings(raw);
        expect(read).not.toThrow();
        for (const r of read()) {
          expect(r.text.length).toBeGreaterThan(0);
          expect(r.text.length).toBeLessThanOrEqual(READING_MAX);
          expect(r.box[0]).toBeGreaterThanOrEqual(0);
          expect(r.box[2]).toBeLessThanOrEqual(1);
          expect(r.box[2]).toBeGreaterThan(r.box[0]);
          expect(r.box[3]).toBeGreaterThan(r.box[1]);
        }
      }),
    );
  });
  it('reads back what a model wrote when it is well formed', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.record({ near: fc.string(), text: fc.stringMatching(/^[a-z0-9]{1,40}$/), box })),
        (items) => {
          const found = parseReadings(JSON.stringify(items));
          const valid = items.filter((i) => i.box[2] > i.box[0] && i.box[3] > i.box[1]);
          expect(found.map((f) => f.text)).toEqual(valid.map((i) => i.text));
        },
      ),
    );
  });
});

describe('overlap and snapBox (property)', () => {
  it('overlap is symmetric and within 0 to 1', async () => {
    await fc.assert(
      fc.property(box, box, (a, b) => {
        const share = overlap(a, b);
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1 + 1e-9);
        expect(share).toBeCloseTo(overlap(b, a), 9);
      }),
    );
  });
  it('snapBox answers the box itself or one of the pictures', async () => {
    await fc.assert(
      fc.property(box, fc.array(box), (a, pictures) => {
        const got = snapBox(a, pictures);
        expect(got === a || pictures.includes(got)).toBe(true);
      }),
    );
  });
});

describe('layout (property)', () => {
  it('keeps every word in order and every line but the last ends in a space', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z0-9]{1,8}$/), { maxLength: 60 }),
        fc.double({ min: 1, max: 500, noNaN: true }),
        fc.double({ min: 1, max: 500, noNaN: true }),
        (words, w, h) => {
          const { lines } = layout(words.join(' '), w, h, (t, s) => t.length * s * 0.5);
          expect(lines.flatMap((l) => l.text.split(/\s+/).filter(Boolean))).toEqual(words);
          lines.slice(0, -1).forEach((l) => expect(l.text.endsWith(' ')).toBe(true));
          expect(lines.length).toBeLessThanOrEqual(40);
        },
      ),
    );
  });
});
