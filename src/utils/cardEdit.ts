import { HOWTO_SECTIONS, type HowtoJson, type ScoringJson, type SetupCardJson } from '../data/gameCards';

/**
 * The review sheet's edit mode (#517): steps and rules as editable, draggable lines, converted
 * back. Pure, tested without the sheet. Edited lines keep untouched counts, level and sources; new
 * ones have no source and apply to all counts.
 */

/** The parts the owner edits as lines; the calculator is a type, not text. */
export type EditKind = 'setup' | 'scoring' | 'howto';

type SetupLine = SetupCardJson['lines'][number];
type Rule = ScoringJson['rules'][number];
type HowtoLine = HowtoJson['lines'][number];
type Part = SetupCardJson | ScoringJson | HowtoJson;

/** A line being edited: key, words, player counts (null: all) and stored origin (null: new). */
export interface Row {
  key: string;
  text: string;
  counts: number[] | null;
  was: SetupLine | Rule | HowtoLine | null;
}

/** The words of the link to the first-player picker, as the stored `{ pick }` has them. */
const PICK_WORDS = 'Pick a player';

/** Setup line pieces as one string, non-plain ones braced: `{5}` numbers, `{pick}`. */
export function setupToText(text: SetupLine['text']): string {
  return text.map((t) => (typeof t === 'string' ? t : 'n' in t ? `{${t.n}}` : '{pick}')).join('');
}

/** The inverse of `setupToText`; the same split `api/_lib/cardDraft.ts`'s `setupText` makes of a draft. */
export function textToSetup(text: string): SetupLine['text'] {
  // A split on one capture group alternates words and the captured braces, so the odd entries are the numbers.
  return text
    .split(/(\{[^{}]+\})/)
    .map((part, i) => {
      if (i % 2 === 0) return part;
      const inner = part.slice(1, -1).trim();
      return inner.toLowerCase() === 'pick' ? { pick: PICK_WORDS } : { n: inner };
    })
    .filter((part) => part !== '');
}

/** A scoring rule as edited, with braces where stored with stars (`**5**`). */
export const ruleToText = (text: string): string => text.replace(/\*\*(.+?)\*\*/g, '{$1}');

/** The inverse of `ruleToText`. */
export const textToRule = (text: string): string => text.replace(/\{([^{}]+)\}/g, '**$1**');

/** Toggles `n` among `all`: null when all on, unchanged if none would remain. */
export function toggleCount(counts: readonly number[] | null, all: readonly number[], n: number): number[] | null {
  const on = counts ?? all;
  const next = on.includes(n) ? on.filter((c) => c !== n) : [...on, n].toSorted((x, y) => x - y);
  if (next.length === 0) return counts === null ? null : [...counts];
  return all.every((c) => next.includes(c)) ? null : next;
}

const sameCounts = (a: readonly number[] | null, b: readonly number[] | null) =>
  a === null || b === null ? a === b : a.length === b.length && a.every((n, i) => n === b[i]);

const linesOf = (kind: EditKind, card: Part): (SetupLine | Rule | HowtoLine)[] =>
  kind === 'scoring' ? (card as ScoringJson).rules : (card as SetupCardJson | HowtoJson).lines;

/** A part's lines as rows, in order. */
export function rowsOf(kind: EditKind, card: Part): Row[] {
  return linesOf(kind, card).map((line) => ({
    key: line.id,
    text: kind === 'setup' ? setupToText((line as SetupLine).text) : ruleToText((line as Rule | HowtoLine).text),
    counts: line.counts,
    was: line,
  }));
}

/** A new line's id: the part's letter and the next number above any id given (`s7`, `r4`). */
export function newId(kind: EditKind, taken: readonly string[]): string {
  const letter = kind === 'setup' ? 's' : kind === 'howto' ? 'h' : 'r';
  const top = taken.reduce((max, id) => {
    const n = id.startsWith(letter) && /^\d+$/.test(id.slice(1)) ? Number(id.slice(1)) : 0;
    return Math.max(max, n);
  }, 0);
  return `${letter}${top + 1}`;
}

/** Appends a blank row with an id above all stored and current ids. */
export function addRow(kind: EditKind, rows: readonly Row[], stored: Part): Row[] {
  const taken = [...linesOf(kind, stored).map((l) => l.id), ...rows.map((r) => r.key)];
  return [...rows, { key: newId(kind, taken), text: '', counts: null, was: null }];
}

/** The rows without the one at `at`. */
export const removeRow = (rows: readonly Row[], at: number): Row[] => rows.filter((_, i) => i !== at);

/** The row at `from` moved to index `to` (kept within the list), the others in their order. */
export function moveRow(rows: readonly Row[], from: number, to: number): Row[] {
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(Math.min(Math.max(to, 0), next.length), 0, moved!);
  return next;
}

/** The rows with the counts of the one at `at` replaced. */
export const setRowCounts = (rows: readonly Row[], at: number, counts: number[] | null): Row[] =>
  rows.map((r, i) => (i === at ? { ...r, counts } : r));

/** `text` with `{pick}` put in at index `at` (clamped to the text). */
export const insertPick = (text: string, at: number): string => {
  const i = Math.min(Math.max(at, 0), text.length);
  return `${text.slice(0, i)}{pick}${text.slice(i)}`;
};

/** The rows with the text of the one at `at` replaced. */
export const setRowText = (rows: readonly Row[], at: number, text: string): Row[] =>
  rows.map((r, i) => (i === at ? { ...r, text } : r));

/**
 * A dragged row's drop index for pointer `y`, from pre-drag row centers: after all others above it.
 */
export function dropIndex(centers: readonly number[], from: number, y: number): number {
  return centers.filter((c, i) => i !== from && c < y).length;
}

/** The stored part from saved rows, or why not: blanks drop; none left is no part. */
export function cardOf(kind: EditKind, stored: Part, rows: readonly Row[]): { card: Part } | { problem: string } {
  const kept = rows.filter((r) => r.text.trim() !== '');
  if (kept.length === 0)
    return {
      problem: `Add at least one ${kind === 'setup' ? 'step' : kind === 'howto' ? 'line' : 'rule'}, or discard the part.`,
    };
  const mine = { counts: null, sources: [] };
  if (kind === 'scoring') {
    const rules = kept.map((r): Rule => {
      const was = r.was as Rule | null;
      const text = textToRule(r.text.trim());
      if (!was) return { id: r.key, text, outcome: null, ...mine, counts: r.counts };
      return text === was.text && sameCounts(r.counts, was.counts) ? was : { ...was, text, counts: r.counts };
    });
    return { card: { ...(stored as ScoringJson), rules } };
  }
  if (kind === 'howto') {
    // A new line takes the section and phase above (first: Goal), reading in place.
    let section: HowtoLine['section'] = HOWTO_SECTIONS[0].key;
    let phase: string | null = null;
    const howto = kept.map((r): HowtoLine => {
      const was = r.was as HowtoLine | null;
      const text = textToRule(r.text.trim());
      if (was) [section, phase] = [was.section, was.phase ?? null];
      if (!was) return { id: r.key, section, phase, text, level: null, ...mine, counts: r.counts };
      return text === was.text && sameCounts(r.counts, was.counts) ? was : { ...was, text, counts: r.counts };
    });
    return { card: { ...(stored as HowtoJson), lines: howto } };
  }
  const lines = kept.map((r): SetupLine => {
    const was = r.was as SetupLine | null;
    const text = r.text.trim();
    if (!was) return { id: r.key, text: textToSetup(text), level: null, starts: false, ...mine, counts: r.counts };
    return text === setupToText(was.text) && sameCounts(r.counts, was.counts)
      ? was
      : { ...was, text: textToSetup(text), counts: r.counts };
  });
  return { card: { ...(stored as SetupCardJson), levels: lines.some((l) => l.level !== null), lines } };
}

/** Whether saving the rows would change the stored part's lines. */
export function isChanged(kind: EditKind, stored: Part, rows: readonly Row[]): boolean {
  const next = cardOf(kind, stored, rows);
  return !('card' in next) || JSON.stringify(linesOf(kind, next.card)) !== JSON.stringify(linesOf(kind, stored));
}

/** A scoring rule's game-ending meaning; null if only points. */
export function outcomeNote(rule: Pick<Rule, 'outcome' | 'end'>): string | null {
  const outcome = rule.outcome ?? (rule.end ? 'neither' : null);
  if (outcome === null) return null;
  return outcome === 'win' ? 'You win' : outcome === 'lose' ? 'You lose' : 'When the game ends';
}

/** What a stored line has that the editor doesn't change, in words under its text. */
export function notesOf(kind: EditKind, line: SetupLine | Rule | HowtoLine | null): string[] {
  if (!line) return [];
  const notes: string[] = [];
  if (kind === 'howto') {
    notes.push(HOWTO_SECTIONS.find((s) => s.key === (line as HowtoLine).section)!.title);
    const phase = (line as HowtoLine).phase;
    if (phase) notes.push(phase);
  }
  const level = kind === 'scoring' ? null : (line as SetupLine | HowtoLine).level;
  if (level !== null) notes.push(level === 'new' ? 'New players only' : 'Experienced players only');
  if (kind === 'setup' && (line as SetupLine).starts) notes.push('Says who starts');
  if (kind === 'scoring') {
    const note = outcomeNote(line as Rule);
    if (note) notes.push(note);
  }
  return notes;
}
