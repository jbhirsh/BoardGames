// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readCard, readCards, setupCardOf, type SetupCardJson } from '../data/gameCards';

describe('stored cards, for any input', () => {
  it('a reader never throws, whatever text it is given', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('setup', 'scoring', 'calculator' as const),
        fc.string(),
        fc.jsonValue(),
        (kind, text, json) => {
          expect(() => readCard(kind, text)).not.toThrow();
          expect(() => readCard(kind, JSON.stringify(json))).not.toThrow();
          expect(() => readCards([{ gameId: 'g', kind, body: text }])).not.toThrow();
        },
      ),
    );
  });

  it('a card shows only lines its count and level allow, each once', () => {
    const steps = fc.array(
      fc.record(
        {
          id: fc.uuid(),
          text: fc.constant<string[]>(['A step']),
          counts: fc.option(fc.array(fc.integer({ min: 1, max: 6 }), { maxLength: 3 }), { nil: null }),
          level: fc.constantFrom('new', 'experienced', null),
          starts: fc.boolean(),
          book: fc.constant(1),
          page: fc.constant(1),
          quote: fc.constant('q'),
        },
        { requiredKeys: ['id', 'text', 'counts', 'level', 'starts', 'book', 'page', 'quote'] },
      ),
      { maxLength: 10 },
    );
    fc.assert(
      fc.property(steps, fc.integer({ min: 1, max: 6 }), fc.boolean(), (list, n, experienced) => {
        const json: SetupCardJson = { counts: [n], levels: true, lines: list };
        const lines = setupCardOf(json)
          .lines(n, experienced)
          .filter((l) => l.id !== 'pick-first');
        const ids = lines.map((l) => l.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const s of list) {
          const shown =
            (s.counts === null || s.counts.includes(n)) &&
            (s.level === null || (s.level === 'experienced') === experienced);
          expect(ids.includes(s.id)).toBe(shown);
        }
      }),
    );
  });
});
