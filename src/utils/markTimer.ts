/**
 * Marks a rule's words that name a timer (#912), as `{timer: 60-second timer}`. `lineMarks` cuts
 * the line there and `LineText` draws them. Once a line, so `seen` is kept across a line's
 * parts. "timer person" and "without a timer" name none. Marks already there are passed over.
 */
const TIMER = /(?<![\w-])(?:\d+[- ](?:second|minute)[- ]|sand[- ])?timer(?![\w-])(?!\s+person)/gi;
const WITHOUT = /(?<![\w-])(?:without|no)(?:\s+(?:a|an|the|any))?\s+$/i;

export function markTimer(text: string, seen: { done?: boolean }): string {
  return text
    .split(/(\{[^{}]*\})/)
    .map((stretch, i) => {
      // The odd entries are the marks.
      if (i % 2 === 1 || seen.done) return stretch;
      for (const found of stretch.matchAll(TIMER)) {
        const before = stretch.slice(0, found.index);
        if (WITHOUT.test(before)) continue;
        seen.done = true;
        return `${before}{timer: ${found[0]}}${stretch.slice(found.index + found[0].length)}`;
      }
      return stretch;
    })
    .join('');
}

/** Whether words name a timer. */
export const namesTimer = (text: string): boolean => markTimer(text, {}) !== text;
