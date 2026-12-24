// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScoringJson } from '../data/gameCards';
import { addRow, cardOf, dropIndex, moveRow, rowsOf, textToSetup, type Row } from '../utils/cardEdit';
import { setupToText } from '../data/lineMarks';

const words = fc.string({ minLength: 1, maxLength: 40 }).filter((t) => t.trim() !== '');
const part = (n: number): ScoringJson => ({
  rules: Array.from({ length: n }, (_, i) => ({
    id: `r${i + 1}`,
    text: `Rule ${i + 1}`,
    counts: null,
    outcome: null,
    sources: [{ book: 1, page: 2, quote: 'q' }],
  })),
});
const rowsFor = (n: number): Row[] => rowsOf('scoring', part(n));

describe('editing lines', () => {
  it('reads back the setup line it wrote, whatever the words', async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.string({ maxLength: 12 }).filter((t) => !/[{}]/.test(t)),
            fc.record({ n: fc.stringMatching(/^[0-9a-z]{1,8}$/) }),
          ),
          { maxLength: 8 },
        ),
        (text) => {
          const again = textToSetup(setupToText(text));
          expect(setupToText(again)).toBe(setupToText(text));
        },
      ),
    );
  });

  it('a move keeps every row once, and a drop lands inside the list', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.nat(40), fc.integer({ min: -5, max: 50 }), (n, from, to) => {
        const rows = rowsFor(n);
        const moved = moveRow(rows, from % n, to);
        expect(moved.map((r) => r.key).sort()).toEqual(rows.map((r) => r.key).sort());
        const centers = rows.map((_, i) => i * 40 + 20);
        const at = dropIndex(centers, from % n, to * 10);
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(n);
      }),
    );
  });

  it('a new line never reuses an id, and the saved part has no blank line and no source on it', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 6 }), fc.array(words, { minLength: 1, maxLength: 4 }), (n, added) => {
        const stored = part(n);
        let rows = rowsOf('scoring', stored);
        for (const text of added) {
          rows = addRow('scoring', rows, stored);
          rows = rows.map((r, i) => (i === rows.length - 1 ? { ...r, text } : r));
        }
        expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
        const { card } = cardOf('scoring', stored, rows) as { card: ScoringJson };
        expect(card.rules.every((r) => r.text.trim() === r.text && r.text !== '')).toBe(true);
        expect(card.rules.slice(n).every((r) => r.sources.length === 0)).toBe(true);
      }),
    );
  });
});
