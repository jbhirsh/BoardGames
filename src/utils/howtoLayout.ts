/**
 * Layout of a rule card line (setup, scoring, How to play) or a description's section, from plain
 * text prefixes:
 *
 * - `1.` numbered steps;
 * - `- Label: text` a label table, bare `- ` bullets;
 * - `| a | b |` a table, first row headings.
 *
 * Mixed or none: paragraphs. Pure.
 */

import { must } from '../../shared/must.ts';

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
// A table label is short (≤40 characters), not its own sentence. Braced words (`{pick: …}`) count as one.
const LABEL = /^((?:\{[^{}]*\}|[^:.!?{}]){1,40}):\s+(.+)/;

/** An item's label and text. Null when it has none, or when its colon is inside bold words. */
function labelOf(item: string): { label: string; text: string } | null {
  const m = LABEL.exec(item);
  return m && must(m[1]).split('**').length % 2 === 1 ? { label: must(m[1]).trim(), text: must(m[2]) } : null;
}

const cellsOf = (row: string) => row.split('|').map((c) => c.trim());

function blockOf(lines: readonly string[]): HowtoBlock {
  const steps = lines.map((l) => STEP.exec(l)?.[1]);
  if (steps.every((s) => s !== undefined)) return { kind: 'steps', items: steps as string[] };
  const items = lines.map((l) => ITEM.exec(l)?.[1]);
  if (items.every((s) => s !== undefined)) {
    const rows = (items as string[]).map(labelOf);
    return rows.every((r) => r !== null) ? { kind: 'labels', rows } : { kind: 'bullets', items: items as string[] };
  }
  const rows = lines.map((l) => ROW.exec(l)?.[1]);
  if (rows.every((r) => r !== undefined)) {
    const [head, ...body] = (rows as string[]).map(cellsOf);
    // A table has a row under its headings, each with as many cells.
    if (body.length > 0 && body.every((r) => r.length === must(head).length))
      return { kind: 'table', head: must(head), rows: body };
  }
  return { kind: 'paragraphs', items: [...lines] };
}

/** Whether a line has columns, which need the card's whole width: its page chips go under it. */
export function hasColumns(text: string): boolean {
  const kind = howtoLayout(text).block?.kind;
  return kind === 'labels' || kind === 'table';
}

/** The layout of a line's text: its first line as the lead, unless that line already opens the list. */
export function howtoLayout(text: string): HowtoLayout {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (lines.length <= 1) return { lead: lines[0] ?? '', block: null };
  const opensList = STEP.test(must(lines[0])) || ITEM.test(must(lines[0])) || ROW.test(must(lines[0]));
  const [lead, rest] = opensList ? ['', lines] : [must(lines[0]), lines.slice(1)];
  return { lead, block: blockOf(rest) };
}

/** The same layout with each of its words changed by `change`, in reading order. */
export function changeWords({ lead, block }: HowtoLayout, change: (words: string) => string): HowtoLayout {
  const first = change(lead);
  if (block === null) return { lead: first, block };
  if (block.kind === 'labels')
    return {
      lead: first,
      block: { ...block, rows: block.rows.map((r) => ({ label: change(r.label), text: change(r.text) })) },
    };
  if (block.kind === 'table')
    return {
      lead: first,
      block: { ...block, head: block.head.map((c) => change(c)), rows: block.rows.map((r) => r.map((c) => change(c))) },
    };
  return { lead: first, block: { ...block, items: block.items.map((i) => change(i)) } };
}
