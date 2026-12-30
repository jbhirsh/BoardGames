// How a game's Scoring Rules are grouped (ScoringRules). Pure.
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { rowRules } from './rowRules';
import { must, present } from '../../shared/must.ts';

/** Rules under one heading. */
export interface RuleGroup {
  /** Null where a heading would only repeat the card's title. */
  name: string | null;
  /** The sheet's rows it is about, when it is named for a topic they share. */
  rows?: string;
  optional?: boolean;
  pictures: string[];
  lines: RuleLine[];
}

/** Its first sentence is about a tie. A rule that only mentions one later is about something else. */
const TIE = /^(?:(?!\. |\n)[^])*\b(?:ties?|tied)\b/i;
const OPTIONAL = /^(\**)optional rule:\1\s/i;
/** What a rule opens with, before its colon: "**Science:** for each symbol". Not one bold to its end. */
const OPENING = /^(\**)([^:*\n.]{1,40}):\1\s([^]*)/;
/** An opening that says when a rule applies, not what it is about. */
const WHEN = /^(optional rule|solo|for \d)/i;
/** Words an opening adds to its heading and still says the same: "Civilian structures". */
const FILLER = new Set(['structures', 'cards', 'tokens', 'points', 'scoring', 'the']);

const openingOf = (text: string) => OPENING.exec(text)?.[2];
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
const firstLine = (text: string) => must(text.split('\n')[0]);

const saying = (line: RuleLine, text: string): RuleLine => ({
  ...line,
  text: text.charAt(0).toUpperCase() + text.slice(1),
});
/** A rule without its opening. */
const withoutOpening = (line: RuleLine) => saying(line, must(present(OPENING.exec(line.text))[3]));

/** Whether an opening only repeats a heading, or the heading less its bracket. */
const repeats = (opening: string, heading: string) =>
  [heading, heading.replace(/\(.*/, '')].some((h) => {
    const [said, name] = [wordsIn(opening), wordsIn(h)];
    return name.every((w) => said.includes(w)) && said.every((w) => name.includes(w) || FILLER.has(w));
  });

/** Rules about the same rows, and what they all open with when that is what brought them together. */
interface RowGroup {
  rows: PadField[];
  lines: RuleLine[];
  topic?: string;
}

/**
 * The lines about each row or set of rows. A line on several goes to the first with lines of its own.
 * Ticket to Ride's lengths are one set, whichever of them a line is about.
 */
function byRow(rowsOf: ReadonlyMap<RuleLine, PadField[]>): RowGroup[] {
  const alone = new Set([...rowsOf.values()].filter((rows) => rows.length === 1).map((rows) => must(rows[0])));
  const groups = new Map<string, RowGroup>();
  for (const [line, all] of rowsOf) {
    if (all.length === 0) continue;
    const cars = all.every((f) => f.cars);
    const home = cars ? undefined : all.find((f) => alone.has(f));
    const rows = home ? [home] : all;
    const key = cars ? 'cars' : rows.map((f) => f.id).join();
    const group = groups.get(key) ?? { rows: [], lines: [] };
    groups.set(key, { rows: [...new Set([...group.rows, ...rows])], lines: [...group.lines, line] });
  }
  return [...groups.values()];
}

/** Groups whose rules open with one topic made one: "Science" is the symbols' and the sets'. */
function byTopic(groups: readonly RowGroup[]): RowGroup[] {
  const topics = new Map<string, RowGroup[]>();
  for (const g of groups)
    for (const topic of new Set(g.lines.map((l) => openingOf(l.text))))
      if (topic && !WHEN.test(topic)) topics.set(topic, [...(topics.get(topic) ?? []), g]);
  let joined = [...groups];
  for (const [topic, its] of topics) {
    if (its.length < 2 || !its.every((g) => joined.includes(g))) continue;
    const whole = { topic, rows: its.flatMap((g) => g.rows), lines: its.flatMap((g) => g.lines) };
    joined = [...joined.filter((g) => !its.includes(g)), whole];
  }
  return joined;
}

/** A group of rows' rules under their heading, each without an opening that repeats it. */
function headed({ rows, lines, topic }: RowGroup): RuleGroup {
  const one = rows.length === 1 ? must(rows[0]) : null;
  const shorts = rows.map((f) => f.short ?? f.label).join(', ');
  const name = topic ?? (one ? one.label : rows.every((f) => f.cars) ? 'Train routes' : shorts);
  const optional = lines.every((l) => OPTIONAL.test(l.text));
  const says = one ? [one.label, one.short ?? one.label] : [name];
  return {
    name,
    ...(topic ? { rows: shorts } : {}),
    ...(optional ? { optional } : {}),
    pictures: [...new Set(rows.flatMap((f) => (f.icon && 'picture' in f.icon ? [f.icon.picture] : [])))],
    lines: lines.map((l) => {
      const opening = openingOf(l.text);
      return opening && (optional || says.some((h) => repeats(opening, h))) ? withoutOpening(l) : l;
    }),
  };
}

/**
 * How the game ends, who wins and ties, then each row's rules in the sheet's order. The optional
 * and the general ones are last. A game with no sheet has only the first and last kinds.
 */
export function groupRules(lines: readonly RuleLine[], fields: readonly PadField[] = []): RuleGroup[] {
  const own = rowRules(fields, lines);
  // By its first line, as a row for one size has its table cut to that size.
  const rowsOf = new Map(
    lines.map((l) => [
      l,
      fields.filter((f) => must(own.get(f.id)).some((o) => firstLine(o.text) === firstLine(l.text))),
    ]),
  );
  const at = (f: PadField) => fields.indexOf(f);
  const rows = byTopic(byRow(rowsOf))
    .map((g) => ({ ...g, rows: [...g.rows].sort((a, b) => at(a) - at(b)) }))
    .sort((a, b) => at(must(a.rows[0])) - at(must(b.rows[0])))
    .map(headed);

  const rest = lines.filter((l) => must(rowsOf.get(l)).length === 0);
  const some = (name: string, of: (l: RuleLine) => boolean): RuleGroup[] => {
    const its = rest.filter(of);
    // "The game ends when either happens" under "The game ends when". "Ties go to" keeps its words under "Ties".
    const under = its.map((l) =>
      l.outcome && l.text.startsWith(`${name} `) ? saying(l, l.text.slice(name.length + 1)) : l,
    );
    return its.length > 0 ? [{ name, pictures: [], lines: under }] : [];
  };
  const plain = (l: RuleLine) => !l.outcome && !OPTIONAL.test(l.text);
  const groups = [
    ...some('The game ends when', (l) => l.outcome === 'neither'),
    ...some('You win when', (l) => l.outcome === 'win'),
    ...some('You lose when', (l) => l.outcome === 'lose'),
    ...some('Ties', (l) => plain(l) && TIE.test(l.text)),
    ...rows,
    ...some('Optional rules', (l) => !l.outcome && OPTIONAL.test(l.text)).map((g) => ({
      ...g,
      lines: g.lines.map(withoutOpening),
    })),
    ...some(rows.length > 0 ? 'General rules' : 'Scoring', (l) => plain(l) && !TIE.test(l.text)),
  ];
  return groups.length === 1 && must(groups[0]).name === 'Scoring' ? [{ ...must(groups[0]), name: null }] : groups;
}
