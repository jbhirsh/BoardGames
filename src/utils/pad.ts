// The one score pad's sums (data/pads.ts): each field's points, a player's total and the places.
// Pure (EndPad).
import type { PadField, PadSpec } from '../data/pads';
import { rateNote } from './generatedPads';
import { num } from './scoreInput';
import { places, type TieBreak } from './standings';

/** A field's points for what was entered: the number itself, or `each` for every `per`. */
export function fieldPoints(field: PadField, entered: string | undefined): number {
  const n = num(entered ?? '');
  const { points } = field;
  return points ? Math.floor(Math.max(0, n) / (points.per ?? 1)) * points.each : n;
}

/** A player's points by field and in total. A held field gives its points to the holder alone. */
export function padTotals(
  spec: PadSpec,
  values: Readonly<Record<string, string>>,
  holds?: readonly string[],
): { points: number[]; total: number } {
  const points = spec.fields.map((f) =>
    f.input === 'holder' ? (holds?.includes(f.id) ? f.points!.each : 0) : fieldPoints(f, values[f.id]),
  );
  return { points, total: points.reduce((a, b) => a + b, 0) };
}

/** Each sheet's place: total first (lowest first where `best` is low), then the spec's tie-breaks. */
export function padPlaces(spec: PadSpec, sheets: readonly { points: number[]; total: number }[]): number[] {
  const sign = spec.best === 'low' ? -1 : 1;
  const ties: TieBreak[] = (spec.ties ?? []).map((id) => {
    const at = spec.fields.findIndex((f) => f.id === id);
    return { label: spec.fields[at].label, values: sheets.map((s) => sign * s.points[at]) };
  });
  return places(
    sheets.map((s) => sign * s.total),
    ties,
  );
}

/** What a field's count comes to, in words, under its label: "2 unused food = 1 pt". None for a number typed as is. */
export function pointsNote({ points, label, input }: PadField): string | null {
  if (!points || input === 'holder') return null;
  return rateNote({ label, rate: { count: points.per ?? 1, points: points.each } });
}
