import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import PadIcon, { TrainCars } from './PadIcon';
import { RuleLines } from './ScoringRules';
import SheetFrame from './SheetFrame';

/** What a row of the score sheet is and how it scores: its Scoring Rules lines, opened from its name. */
export default function RowRulesSheet({
  field,
  worth,
  lines,
  slug,
  part,
  art,
  cover,
  onClose,
}: {
  field: PadField;
  /** What one is worth, shown when the game's rules have no line about it. */
  worth: string;
  lines: readonly RuleLine[];
  slug: string;
  part?: string;
  art?: string;
  cover?: string;
  onClose: () => void;
}) {
  const icon = field.cars ? (
    <TrainCars count={field.cars} />
  ) : (
    field.icon && <PadIcon icon={field.icon} art={art} cover={cover} />
  );
  return (
    <SheetFrame title={field.label} icon={icon} onClose={onClose}>
      {(field.track || lines.length === 0) && (
        <p className="text-[16px] leading-[1.4] text-text">{field.track ? `${field.note}.` : worth}</p>
      )}
      {field.track && lines.length > 0 && (
        <h3 className="mt-5 mb-3 text-[14px] font-semibold text-text2">What moved it during play</h3>
      )}
      {lines.length > 0 && (
        <div className="-mx-4 -mt-3 -mb-2">
          <RuleLines lines={lines} slug={slug} part={part} />
        </div>
      )}
    </SheetFrame>
  );
}
