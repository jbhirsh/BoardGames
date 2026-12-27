import type { PadField, PadSpec } from '../data/pads';
import { fieldPoints, pointsNote } from '../utils/pad';
import { cleanInput, num } from '../utils/scoreInput';
import PadIcon from './PadIcon';
import ScoreInput, { LockedField } from './ScoreInput';
import Stepper from './Stepper';
import {
  checkClass,
  checkboxClass,
  dividedClass,
  inputWrapClass,
  labelClass,
  labelTextClass,
  noteClass,
  notesClass,
  rowClass,
} from './scorePadClasses';

/** The most a typed box or a count without a `max` takes. */
const MOST = 9999;
const UNIT = 'pts';

/** The notes under a field's label: its own, then what its count comes to. */
function Notes({ field, id }: { field: PadField; id: string }) {
  const rate = pointsNote(field);
  if (!field.note && !rate) return null;
  return (
    <span className={notesClass}>
      {field.note && <span className={noteClass}>{field.note}</span>}
      {rate && (
        <span className={noteClass} id={`${id}-note`} aria-hidden="true">
          {rate}
        </span>
      )}
    </span>
  );
}

/** A box for each of a pad's fields, for one sheet: a player's, or the table's. */
export default function PadFields({
  spec,
  form,
  values,
  art,
  onValue,
  holds,
  onHold,
}: {
  spec: PadSpec;
  /** What the boxes' ids start with. */
  form: string;
  values: Readonly<Record<string, string>>;
  /** The game's cover, for the fields' crops. */
  art?: string;
  onValue: (id: string, text: string) => void;
  /** Whether this sheet holds a held field, and the tick that gives or drops it. */
  holds: (id: string) => boolean;
  onHold: (id: string, held: boolean) => void;
}) {
  return spec.fields.map((field) => {
    const id = `${form}-${field.id}`;
    const icon = field.icon && <PadIcon icon={field.icon} art={art} cover={spec.cover} />;
    if (field.input === 'holder') {
      const { each } = field.points!;
      return (
        <label key={field.id} className={`sc-row ${checkClass} ${dividedClass}`}>
          <input
            type="checkbox"
            className={checkboxClass}
            checked={holds(field.id)}
            onChange={(e) => onHold(field.id, e.target.checked)}
          />
          {icon}
          <span>
            {field.label}
            <span className={noteClass}>
              {each} {each === 1 ? 'point' : 'points'} to whoever holds it; ticking it here takes it from the player who
              had it
            </span>
          </span>
        </label>
      );
    }
    const stepped = field.input === 'count';
    // A table's converted rows are too tight for one line: the two boxes go under the label.
    const stacked = field.points && spec.sides === 'table';
    const n = num(values[field.id] ?? '');
    const max = field.max ?? MOST;
    return (
      <div key={field.id} className={`sc-row ${rowClass} ${stacked ? 'flex-wrap' : ''}`}>
        <label className={`${labelClass} ${stacked ? 'w-full' : ''}`} htmlFor={stepped ? undefined : id}>
          {icon}
          <span className={labelTextClass}>
            {field.label}
            <Notes field={field} id={id} />
          </span>
        </label>
        {stepped ? (
          <Stepper
            value={String(n)}
            label={field.label}
            onLess={n > 0 ? () => onValue(field.id, String(n - 1)) : undefined}
            onMore={n < max ? () => onValue(field.id, String(n + 1)) : undefined}
          />
        ) : (
          <div className={`${inputWrapClass} ml-auto`}>
            <ScoreInput
              id={id}
              unit={field.points ? 'items' : UNIT}
              value={values[field.id] ?? ''}
              describedBy={pointsNote(field) ? `${id}-note` : undefined}
              onChange={(e) => onValue(field.id, cleanInput(e.target.value, false, MOST))}
            />
            {field.points && (
              <LockedField
                id={`${id}-pts`}
                label={`${field.label} points`}
                text={`${fieldPoints(field, values[field.id])} ${UNIT}`}
              />
            )}
          </div>
        )}
      </div>
    );
  });
}
