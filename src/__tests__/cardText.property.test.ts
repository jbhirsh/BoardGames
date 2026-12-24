// @vitest-environment node
import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { textProblem } from '../../api/_lib/cardText';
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
