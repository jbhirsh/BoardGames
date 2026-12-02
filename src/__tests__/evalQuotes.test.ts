// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import seed from '../../test-fixtures/game-room.fixture.json';
import { parseGoldenSet, type GoldenEntry } from '../../eval/grading';
import { quoteProblems } from '../../eval/quotes';
import type { RulesTextReader } from '../../api/_lib/rulesAssistant';

// The golden set's quote check (eval/quotes.ts), which the eval run makes
// against the rules text in the database, and the golden set itself.

const entry = (over: Partial<GoldenEntry> & Pick<GoldenEntry, 'id'>): GoldenEntry => ({
  game: 'azul',
  question: 'q?',
  matchType: 'contains',
  expected: 'x',
  sourceQuote: '',
  ...over,
});

/** A reader over made-up rows. */
const readerOf = (rows: Record<string, string>): RulesTextReader => ({
  texts: async (keys) => new Map(keys.flatMap((key) => (key in rows ? [[key, rows[key]] as const] : []))),
  partsOf: async () => [],
});

const ROWS = { azul: '[Page 1]\nTake a tile.\n[Page 2]\nScore a row.', 'azul.extra': '[Page 1]\nBonus tiles.' };

describe('quoteProblems', () => {
  it('is empty when every quote is in its text, across a game and the parts named', async () => {
    const entries = [
      entry({ id: 'a', sourceQuote: 'Take a tile.' }),
      entry({ id: 'b', parts: ['extra'], sourceQuote: 'Bonus tiles.' }),
      entry({ id: 'c', parts: ['extra'], sourceQuote: 'Take a tile.' }),
      entry({ id: 'none' }),
    ];
    expect(await quoteProblems(entries, readerOf(ROWS))).toEqual([]);
  });

  it('names an entry whose quote is not there, word for word', async () => {
    const problems = await quoteProblems([entry({ id: 'a', sourceQuote: 'Take two tiles.' })], readerOf(ROWS));
    expect(problems).toEqual([`a: its quote isn't in the rules text word for word: "Take two tiles."`]);
  });

  it('names an entry with no rules text for a rulebook it asks about', async () => {
    const problems = await quoteProblems(
      [
        entry({ id: 'a', game: 'gone', sourceQuote: 'x' }),
        entry({ id: 'b', parts: ['missing'], sourceQuote: 'Take a tile.' }),
      ],
      readerOf(ROWS),
    );
    expect(problems).toEqual(['a: no rules text for gone', 'b: no rules text for azul.missing']);
  });
});

describe("the eval's golden set", () => {
  const { entries } = parseGoldenSet(JSON.parse(readFileSync(join(process.cwd(), 'eval', 'golden-set.json'), 'utf8')));
  const keys = new Set(seed.collection.flatMap((g) => g.rulebooks.map((r) => r.key)));

  it.each(entries.map((e) => [e.id, e] as const))('%s asks about rulebooks the collection has', (_, e) => {
    for (const key of [e.game, ...(e.parts ?? []).map((p) => `${e.game}.${p}`)]) expect(keys.has(key)).toBe(true);
  });
});
