import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseGoldenSet } from '../../eval/grading';

// The rulebooks' own files are checked with the collection, before it is
// imported (api/_db/collectionRules.ts); the eval's quotes of them here.
const RULES_TEXT_DIR = join(process.cwd(), 'rules-text');

describe("the eval's golden set", () => {
  // A quote is where a person checks an expected answer, and the citation
  // entries' expected pages were read off the text's page markers.
  const { entries } = parseGoldenSet(JSON.parse(readFileSync(join(process.cwd(), 'eval', 'golden-set.json'), 'utf8')));
  it.each(entries.filter((e) => e.sourceQuote !== '').map((e) => [e.id, e] as const))(
    '%s quotes its rules text word for word',
    (_, entry) => {
      const text = [entry.game, ...(entry.parts ?? []).map((p) => `${entry.game}.${p}`)]
        .map((key) => readFileSync(join(RULES_TEXT_DIR, `${key}.txt`), 'utf8'))
        .join('\n');
      expect(text).toContain(entry.sourceQuote);
    },
  );
});
