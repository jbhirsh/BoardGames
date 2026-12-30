import type { RulesTextReader } from '../../../api/_lib/rulesAssistant';

/**
 * A reader over made-up rows (key to text), which counts the questions it is
 * asked: the database's, in memory.
 */
export function readerOf(rows: Record<string, string>) {
  const asked = { texts: [] as string[][], parts: [] as string[] };
  const reader: RulesTextReader = {
    texts: (keys) => {
      asked.texts.push(keys);
      return Promise.resolve(new Map(keys.flatMap((key) => (key in rows ? [[key, rows[key]] as const] : []))));
    },
    partsOf: (slug) => {
      asked.parts.push(slug);
      return Promise.resolve(
        Object.keys(rows)
          .filter((key) => key.startsWith(`${slug}.`))
          .map((key) => key.slice(slug.length + 1)),
      );
    },
  };
  return { reader, asked };
}
