// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { gridLayout } from '../utils/keywordGrid';

const widths = fc.array(fc.integer({ min: 30, max: 140 }), { maxLength: 12 });
const cell = fc.integer({ min: 40, max: 130 });

describe('gridLayout, for any widths and any row width', () => {
  it('shows at most four pills, never more than it was given, and never throws', async () => {
    await fc.assert(
      fc.property(widths, cell, (ws, c) => {
        const { shown } = gridLayout(ws, c);
        expect(shown).toBeLessThanOrEqual(Math.min(4, ws.length));
      }),
    );
  });

  it('gives a whole row only to shown pills, and to every shown pill too wide for half the row', async () => {
    await fc.assert(
      fc.property(widths, cell, (ws, c) => {
        const { shown, full } = gridLayout(ws, c);
        for (const i of full) expect(i).toBeLessThan(shown);
        ws.slice(0, shown).forEach((w, i) => {
          if (w > c + 0.5) expect(full.has(i)).toBe(true);
        });
      }),
    );
  });

  it('shows every pill when four or fewer all fit two to a row', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 30, max: 60 }), { minLength: 1, maxLength: 4 }), (ws) => {
        expect(gridLayout(ws, 100).shown).toBe(ws.length);
      }),
    );
  });
});
