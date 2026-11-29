/**
 * Made-up rulebook text for tests of the rules-text checks: ordinary words,
 * marked page by page, the same every run for a given seed, and with next to
 * nothing in common with another seed's.
 */

const VOCABULARY = (
  'each player takes a card from the deck and places it on the table before the next turn begins while others ' +
  'wait their chance to score points by building roads near cities with wood brick wheat sheep stone trade'
).split(' ');

/** A repeatable source of numbers from `seed` (mulberry32), so a made-up text is the same every run. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Pages of ordinary rules prose: `perPage` real words each, a different text for each `seed`. */
export function prose(pages: number, perPage = 120, seed = 1): string {
  const next = random(seed);
  return Array.from(
    { length: pages },
    (_, p) =>
      `[Page ${p + 1}]\n` + Array.from({ length: perPage }, () => VOCABULARY[next() % VOCABULARY.length]).join(' '),
  ).join('\n\n');
}
