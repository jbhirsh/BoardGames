// The golden set's quote check (#384): a quote is where a person checks an
// expected answer, and the citation entries' expected pages were read off the
// text's page markers, so each entry's `sourceQuote` must appear, word for
// word, in the rules text the eval answers from. It was a test of the files
// in rules-text/; the text is in the database now, so the eval run makes the
// check, before it spends any Gemini calls.

import type { RulesTextReader } from '../api/_lib/rulesAssistant.ts';
import type { GoldenEntry } from './grading.ts';

/** The rulebooks an entry asks about: its game's own, and each part named. */
const keysOf = (entry: GoldenEntry): string[] => [entry.game, ...(entry.parts ?? []).map((p) => `${entry.game}.${p}`)];

/** One line for each entry whose quote is not in its rules text (or whose rules text is not there), none when all are. */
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
