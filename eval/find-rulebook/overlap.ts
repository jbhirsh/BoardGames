// How the blind rulebook eval (run.ts, #391) scores a find: the share of the
// stored text's five-word runs it holds. Near 1 is the same file, lower
// another printing or edition, near 0 another book. Pure.

/** Lower-case words of a text: letters and digits only, the `[Page N]` markers dropped. */
function words(text: string): string[] {
  return text
    .replace(/\[Page \d+\]/g, ' ')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '');
}

const SHINGLE = 5;

/** The set of runs of SHINGLE consecutive words. */
function shingles(text: string): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + SHINGLE <= w.length; i++) out.add(w.slice(i, i + SHINGLE).join(' '));
  return out;
}

/** The share of `stored`'s shingles that `found` holds too: 0 to 1, 0 when `stored` has none. */
export function overlap(stored: string, found: string): number {
  const a = shingles(stored);
  if (a.size === 0) return 0;
  const b = shingles(found);
  let held = 0;
  for (const s of a) if (b.has(s)) held++;
  return held / a.size;
}

/** What a blind search came to for one game. */
export type Outcome = 'same' | 'different-edition' | 'none' | 'wrong';

/** Overlap at or over which the found rulebook is the stored one. Under it, the game is judged (sameGame.ts). */
const SAME_MIN = 0.6;

/** An overlap's outcome: same, or null for no pick. Anything between goes to the game's judge. */
export function classify(found: number | null): 'same' | 'none' | 'unsure' {
  if (found === null) return 'none';
  return found >= SAME_MIN ? 'same' : 'unsure';
}

/** Each outcome's count, and the hit rate (the same rulebook or the same game's, found) in [0, 1]. */
export function tally(outcomes: readonly Outcome[]) {
  const counts: Record<Outcome, number> = { same: 0, 'different-edition': 0, none: 0, wrong: 0 };
  for (const o of outcomes) counts[o]++;
  return { counts, hitRate: outcomes.length === 0 ? 0 : (counts.same + counts['different-edition']) / outcomes.length };
}
