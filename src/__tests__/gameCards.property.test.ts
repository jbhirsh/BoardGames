// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { readCard, readCards, setupCardOf, type SetupCardJson } from '../data/gameCards';

describe('stored cards, for any input', () => {
  it('a reader never throws, whatever text it is given', async () => {
    await fc.assert(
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

  it('a card shows only lines its count and level allow, each once', async () => {
    const steps = fc.array(
      fc.record(
        {
          id: fc.uuid(),
          text: fc.constant<string[]>(['A step']),
          counts: fc.option(fc.array(fc.integer({ min: 1, max: 6 }), { maxLength: 3 }), { nil: null }),
          level: fc.constantFrom('new', 'experienced', null),
          starts: fc.boolean(),
          sources: fc.constant<{ book: number; page: number; quote: string }[]>([{ book: 1, page: 1, quote: 'q' }]),
        },
        { requiredKeys: ['id', 'text', 'counts', 'level', 'starts', 'sources'] },
      ),
      { maxLength: 10 },
    );
    await fc.assert(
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

  it('a line for every count never carries a blue number', async () => {
    const line = fc.record({
      id: fc.uuid(),
      text: fc.array(fc.oneof(fc.string({ maxLength: 8 }), fc.record({ n: fc.stringMatching(/^[0-9]{1,3}$/) })), {
        minLength: 1,
        maxLength: 5,
      }),
      counts: fc.constantFrom<number[] | null>(null, [2, 3], [2], [3]),
      level: fc.constant(null),
      starts: fc.constant(false),
      sources: fc.constant([{ book: 1, page: 1, quote: 'q' }]),
    });
    await fc.assert(
      fc.property(fc.array(line, { maxLength: 6 }), fc.constantFrom(2, 3), (lines, n) => {
        const json = { counts: [2, 3], levels: false, lines } as unknown as SetupCardJson;
        for (const shown of setupCardOf(json).lines(n)) {
          const source = lines.find((l) => l.id === shown.id);
          if (!source) continue;
          const everyCount = source.counts === null || [2, 3].every((c) => source.counts!.includes(c));
          if (everyCount) expect(shown.text.every((t) => typeof t === 'string')).toBe(true);
        }
      }),
    );
  });
});
