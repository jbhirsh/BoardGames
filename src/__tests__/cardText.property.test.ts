// @vitest-environment node
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { normalCapitals, textProblem } from '../../api/_lib/cardText';
import { sectionsProblem } from '../../api/_lib/writeUp';

// Card headings share writeUp.ts's text check: one line, at most 60
// characters.
test('a card line is refused for text exactly when a write-up heading is', async () => {
  const noise = fc.oneof(
    fc.string({ maxLength: 70 }),
    fc.constantFrom(
      '<b>x</b>',
      'a &amp; b',
      'see www.example.com',
      'mail a@b.co',
      '@name',
      'http://x.y',
      '[a](b)',
      'x.games',
    ),
  );
  await fc.assert(
    fc.property(noise, fc.string({ maxLength: 12 }), (text, pad) => {
      const t = `${pad}${text}`.replace(/[\r\n]/g, ' ');
      const heading = sectionsProblem([{ heading: t, body: 'Plain words.' }]);
      const card = textProblem(t, 'the heading', 60);
      expect(card === null).toBe(heading === null);
    }),
    { numRuns: 500 },
  );
});

const words = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 20 }),
  fc.constantFrom('HOGWARTS', 'VOLDEMORTs', 'İSTANBUL', 'ΣΟΦΟΣ', '𝐀𝐁𝐂𝐃𝐄𝐅', 'S-P-O-O-N', 'XVIII', 'DARK ARTS'),
);
const answers = fc.letrec((tie) => ({
  value: fc.oneof(
    { depthSize: 'small' },
    words,
    fc.integer(),
    fc.constant(null),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(fc.constantFrom('text', 'lines', 'sources', 'phase'), tie('value'), { maxKeys: 4 }),
  ),
})).value;

/** `value` with each string through `f`, but for what `sources` holds. */
const eachText = (value: unknown, f: (s: string) => string): unknown => {
  if (typeof value === 'string') return f(value);
  if (Array.isArray(value)) return (value as unknown[]).map((v) => eachText(v, f));
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value as Record<string, unknown>);
  return Object.fromEntries(entries.map(([k, v]) => [k, k === 'sources' ? v : eachText(v, f)]));
};

test('normal capitals changes only letter case, once and for all, and never a source', () => {
  // Lower case after decomposing: "İ" lowers to two code units, and "ẞ" doesn't come back from upper case.
  const caseless = (s: string) => s.normalize('NFD').toLowerCase();
  return fc.assert(
    fc.property(answers, (answer) => {
      const once = normalCapitals(answer);
      expect(normalCapitals(once)).toEqual(once);
      expect(eachText(once, caseless)).toEqual(eachText(answer, caseless));
    }),
    { numRuns: 500 },
  );
});
