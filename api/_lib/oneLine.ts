// A fill-in job's result line as the box shows it (#391, #503).

/** The longest result line kept. */
const SUMMARY_MAX = 200;

/** A result line as the box shows it: the first line of the text, its spaces tidied, cut to SUMMARY_MAX; null if blank. */
export function oneLine(text: string | null): string | null {
  const line = (text ?? '').split(/\r\n|\r|\n/).find((l) => l.trim() !== '');
  const tidy = line?.replace(/\s+/g, ' ').trim() ?? '';
  return tidy === '' ? null : tidy.slice(0, SUMMARY_MAX).trimEnd();
}
