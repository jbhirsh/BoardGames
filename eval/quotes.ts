// The golden set's quote check (#384). A person verifies answers by quote,
// and expected pages come from page markers. So each `sourceQuote` must
// appear verbatim in the rules text. It runs before any Claude calls.

import type { RulesTextReader } from '../api/_lib/rulesAssistant.ts';
import type { GoldenEntry } from './grading.ts';

/** The rulebooks an entry asks about: its game's own, and each part named. */
const keysOf = (entry: GoldenEntry): string[] => [entry.game, ...(entry.parts ?? []).map((p) => `${entry.game}.${p}`)];

/** One line per entry whose quote or rules text is missing; empty when all pass. */
export async function quoteProblems(entries: readonly GoldenEntry[], read: RulesTextReader): Promise<string[]> {
  const problems: string[] = [];
  for (const entry of entries.filter((e) => e.sourceQuote !== '')) {
    const texts = await read.texts(keysOf(entry));
    const missing = keysOf(entry).filter((key) => !texts.has(key));
    if (missing.length > 0) problems.push(`${entry.id}: no rules text for ${missing.join(', ')}`);
    else if (![...texts.values()].join('\n').includes(entry.sourceQuote)) {
      problems.push(
        `${entry.id}: its quote isn't in the rules text word for word: ${JSON.stringify(entry.sourceQuote)}`,
      );
    }
  }
  return problems;
}
