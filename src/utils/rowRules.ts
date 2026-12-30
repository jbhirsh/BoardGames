// Which of a game's Scoring Rules lines are about each row of its score sheet (RowRulesSheet). Pure.
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { must } from '../../shared/must.ts';

/** Words in a row's name that don't say which row it is. */
const COMMON = new Set(
  (
    'a after and at bonus by cards claimed each end ending final for from game gold in its left of on or point points ' +
    'remaining score scored scoring the to total track value vp vps when with worth your'
  ).split(' '),
);

/** A word without its plural: "Duchies" and "Duchy", "Houses" and "House". */
const singular = (word: string) =>
  word
    .replace(/ies$/, 'y')
    .replace(/(?<=ss|x|ch|sh)es$/, '')
    .replace(/(?<![su])s$/, '');

/** A text's words, each once, in the order first said. */
const wordsIn = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(singular));

/** A row's own words: those before a bracket, less the common ones, unless it has no others. */
function nameWords(label: string): string[] {
  const all = [...wordsIn(label.replace(/\(.*/, ''))];
  const own = all.filter((w) => !COMMON.has(w));
  return own.length ? own : all;
}

/** A line on who wins a tie, not on points. */
const TIE_BREAK = /\btie.*(\bwins\b|\bvictory\b|goes to|is won)/;

/** A line on points, or on what counts. Others say when a round ends or what a piece does in play. */
const ON_POINTS = /\b(points?|vps?|xp|scores?|scored|worth|counts?|value|bonus|earns?|costs?|final scoring)\b|\$/i;

/** At least this much of a row's name is in a line about it. */
const ENOUGH = 0.5;

/** The size a row is for: 4 in "4-train routes". */
const sizeOf = (label: string) => /^\d+(?=-)/.exec(label)?.[0];

/** The numbers a text names, less those that are points: 4 and 6 in "4 spaces score 7 points, 6 score 15 points". */
const sizesIn = (text: string) => [...text.matchAll(/\b\d+\b(?! (points?|VPs?)\b)/gi)].map(([size]) => size);

/** A table's row for one size: "| 4 | 7 |". */
const SIZE_ROW = /^\| *(\d+) *\|/;

/** A line for one size: a table keeps that size's row. A line only on other sizes is dropped. */
function forSize(line: RuleLine, size: string): RuleLine | null {
  const rows = line.text.split('\n');
  const listed = rows.map((r) => SIZE_ROW.exec(r)?.[1]);
  const sizes = rows.flatMap((r, i) => listed[i] ?? (r.startsWith('|') ? [] : sizesIn(r)));
  if (sizes.length > 0 && !sizes.includes(size)) return null;
  return { ...line, text: rows.filter((_, i) => (listed[i] ?? size) === size).join('\n') };
}

/** Where what a line is about ends: at its verb, or a colon. */
const SUBJECT_ENDS =
  /:|\b(adds?|are|can|costs?|counts?|does|draws?|earns?|gains?|gets?|gives?|has|have|if|is|may|must|scores?|takes?|when)\b/i;

/** The most words a subject has: past them, a verb not listed was missed. */
const SUBJECT_WORDS = 8;

/** The words of a line's subject: "two of the elk cards" in "Two of the elk cards: ...". */
const subjectOf = (text: string) =>
  wordsIn(text.slice(0, SUBJECT_ENDS.exec(text)?.index).split(/\s/, SUBJECT_WORDS).join(' '));

/** Each row's words that no other row's name has. Any row can have cards, so that word is never one. */
function ownWords(named: readonly string[][]): string[][] {
  return named.map((words, i) =>
    words.filter((w) => w !== 'card' && !COMMON.has(w) && !named.some((other, j) => j !== i && other.includes(w))),
  );
}

/** How well a line's words name a row, and how far in it does so first. */
function namedIn(line: string, words: readonly string[]): { score: number; at: number } {
  const said = [...wordsIn(line)];
  const hits = words.filter((w) => said.includes(w));
  if (hits.length / words.length < ENOUGH) return { score: 0, at: 0 };
  return { score: hits.length + hits.length / words.length, at: Math.min(...hits.map((w) => said.indexOf(w))) };
}

/**
 * Each row's lines, by its id. A row with a pattern (`PadField.rule`) has the lines it matches. A line
 * naming two rows goes to the first: "Each Duke is worth 1 for every Duchy" is the Duke's.
 */
export function rowRules(fields: readonly PadField[], lines: readonly RuleLine[]): Map<string, RuleLine[]> {
  // Dominion's two rulebooks both say what an Estate is worth
  const scoring = lines.filter(
    (l, i) => !l.outcome && !TIE_BREAK.test(l.text) && lines.findIndex((other) => other.text === l.text) === i,
  );
  const named = fields.map((f) => nameWords(f.label));
  const own = ownWords(named);
  const found = scoring.map((line) => {
    const rows = named.map((words) => namedIn(ON_POINTS.test(line.text) ? line.text : '', words));
    const best = Math.max(...rows.map((r) => r.score));
    const first = Math.min(...rows.filter((r) => r.score === best).map((r) => r.at));
    return rows.map((r) => (r.score === best && r.at === first ? r.score : 0));
  });
  const most = fields.map((_, i) => Math.max(0, ...found.map((row) => must(row[i]))));
  const picked = fields.map((f, i) => {
    const said = scoring.filter((l) => f.rule?.test(l.text));
    return new Set(said.length ? said : scoring.filter((_, l) => must(most[i]) > 0 && must(found[l])[i] === most[i]));
  });
  const unclaimed = (line: RuleLine) => !picked.some((has) => has.has(line));
  const isAbout = (line: RuleLine, l: number, i: number) => {
    const subject = subjectOf(line.text);
    const whole = must(own[i]).length > 1 && must(must(found[l])[i]) > must(named[i]).length;
    return whole || must(own[i]).some((w) => subject.has(w));
  };
  return new Map(
    fields.map((f, i) => {
      const its = scoring.filter((line, l) => must(picked[i]).has(line) || (unclaimed(line) && isAbout(line, l, i)));
      const size = sizeOf(f.label);
      return [f.id, size === undefined ? its : its.flatMap((l) => forSize(l, size) ?? [])];
    }),
  );
}
