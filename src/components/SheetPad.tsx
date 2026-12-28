import type { CalculatorJson } from '../data/gameCards';
import { specFromSheet } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import EndPad from './EndPad';

type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;

/** A stored score sheet card (data/gameCards.ts) on the one pad (EndPad), its game's icons beside its rows. */
export default function SheetPad({
  slug,
  part,
  rules,
  seats,
  ruleLines,
  art,
  preview,
}: {
  slug: string;
  /** The game inside `slug` these are for, when it has cards of its own (#575). */
  part?: string;
  rules: Sheet;
  seats: { min: number; max: number };
  ruleLines: (players: number) => readonly RuleLine[];
  /** The game's cover, for the icons' crops. */
  art?: string;
  /** The review sheet's sample, in a pop-up. */
  preview?: boolean;
}) {
  const key = part ? `${slug}.${part}` : slug;
  return (
    <EndPad
      spec={specFromSheet(rules, key)}
      storageKey={`gameroom:score:card:${key}`}
      seats={seats}
      ruleLines={ruleLines}
      slug={slug}
      part={part}
      art={art}
      preview={preview}
    />
  );
}
