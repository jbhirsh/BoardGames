/**
 * How a How to play line lays itself out: a line's text can carry a list on
 * the lines under its first sentence, which the card draws as numbered steps,
 * a table of labels and what each does, a small table with headings, or
 * bullets, so a rule with several cases reads at a glance instead of as one
 * long sentence. The text stays plain words (the owner edits it as text, and
 * nothing in it is markup the page runs): each item line starts with what says
 * its kind.
 *
 * - `1. Roll the dice` lines are steps, drawn numbered in order.
 * - `- Label: what it does` lines, each with a short label before its colon,
 *   are a table of labels; `- ` lines without one are bullets.
 * - `| a | b |` lines are a table whose first row is its headings.
 *
 * A line whose item lines mix kinds, or that has none, is paragraphs: each of
 * its lines as written. Pure: no clock, network or storage.
 */

export type HowtoBlock =
  | { kind: 'steps'; items: string[] }
  | { kind: 'labels'; rows: { label: string; text: string }[] }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'paragraphs'; items: string[] };

/** A line's words: the sentence it opens with (empty when it opens on its list), then its list or paragraphs. */
export interface HowtoLayout {
  lead: string;
  block: HowtoBlock | null;
}

// Each line is trimmed first, so an item runs to its line's end.
const STEP = /^\d{1,2}[.)]\s+(.+)/;
const ITEM = /^[-•]\s+(.+)/;
const ROW = /^\|(.+)\|$/;
// A label before a colon is a table's label only when it is short (at most 40 characters) and no sentence of its own.
const LABEL = /^([^:.!?]{1,40}):\s+(.+)/;

const cellsOf = (row: string) => row.split('|').map((c) => c.trim());

function blockOf(lines: readonly string[]): HowtoBlock {
  const steps = lines.map((l) => STEP.exec(l)?.[1]);
  if (steps.every((s) => s !== undefined)) return { kind: 'steps', items: steps as string[] };
  const items = lines.map((l) => ITEM.exec(l)?.[1]);
  if (items.every((s) => s !== undefined)) {
    const labelled = (items as string[]).map((i) => LABEL.exec(i));
    return labelled.every((m) => m !== null)
      ? { kind: 'labels', rows: labelled.map((m) => ({ label: m![1].trim(), text: m![2] })) }
      : { kind: 'bullets', items: items as string[] };
  }
  const rows = lines.map((l) => ROW.exec(l)?.[1]);
  if (rows.every((r) => r !== undefined)) {
    const [head, ...body] = (rows as string[]).map(cellsOf);
    // A table has a row under its headings, each with as many cells.
    if (body.length > 0 && body.every((r) => r.length === head.length)) return { kind: 'table', head, rows: body };
  }
  return { kind: 'paragraphs', items: [...lines] };
}

/** The layout of a line's text: its first line as the lead, unless that line already opens the list. */
export function howtoLayout(text: string): HowtoLayout {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (lines.length <= 1) return { lead: lines[0] ?? '', block: null };
  const opensList = STEP.test(lines[0]) || ITEM.test(lines[0]) || ROW.test(lines[0]);
  const [lead, rest] = opensList ? ['', lines] : [lines[0], lines.slice(1)];
  return { lead, block: blockOf(rest) };
}
