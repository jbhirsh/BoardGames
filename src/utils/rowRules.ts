// Which of a game's Scoring Rules lines are about each row of its score sheet (RowRulesSheet). Pure.
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';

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

const wordsOf = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(singular));

/** A row's own words: those before a bracket, less the common ones, unless it has no others. */
function nameWords(label: string): string[] {
  const all = [...wordsOf(label.replace(/\(.*/, ''))];
  const own = all.filter((w) => !COMMON.has(w));
  return own.length ? own : all;
}

/** A line on who wins a tie, not on points. */
const TIE_BREAK = /\btie.*(\bwins\b|\bvictory\b|goes to|is won)/;

/** At least this much of a row's name is in a line about it. */
const ENOUGH = 0.5;

/**
 * Each row's lines, by its id. A row written here says which are its own (`PadField.rule`). Another,
 * or one whose rules were reworded since, takes the lines with the most of its name, and a line goes to the rows it names best.
 */
export function rowRules(fields: readonly PadField[], lines: readonly RuleLine[]): Map<string, RuleLine[]> {
  const scoring = lines.filter((l) => !l.outcome && !TIE_BREAK.test(l.text));
  const named = fields.map((f) => nameWords(f.label));
  const found = scoring.map((line) => {
    const said = wordsOf(line.text);
    return named.map((words) => {
      const hits = words.filter((w) => said.has(w)).length;
      return hits / words.length >= ENOUGH ? hits + hits / words.length : 0;
    });
  });
  return new Map(
    fields.map((f, i) => {
      const own = scoring.filter((l) => f.rule?.test(l.text));
      if (own.length) return [f.id, own];
      const most = Math.max(0, ...found.map((row) => row[i]!));
      return [
        f.id,
        scoring.filter((_, l) => most > 0 && found[l]![i] === most && found[l]![i] === Math.max(...found[l]!)),
      ];
    }),
  );
}
