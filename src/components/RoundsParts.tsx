import { useId, type ReactNode, type Ref } from 'react';
import { showScore } from '../utils/scoreInput';
import {
  finishedNewGameClass,
  formClass,
  labelClass,
  nextClass,
  panelClass,
  quietButtonClass,
  segButtonClass,
  segClass,
  sheetCellClass,
  sheetClass,
  sheetCornerClass,
  sheetEditCellClass,
  sheetEditRowHeadClass,
  sheetHeadClass,
  sheetRowHeadClass,
  sheetTotalCellClass,
  sheetTotalHeadClass,
  sheetWrapClass,
  winFootClass,
} from './scorePadClasses';

// Parts the round pads (ScoreboardPad, HandsPad) share: the entry panel, its buttons, the rounds table, the footer.

/** The panel a round is entered in: its heading (the round, or the one being fixed) and the form's rows. */
export function RoundForm({
  formId,
  title,
  titleRef,
  aside,
  children,
}: {
  formId: string;
  title: string;
  titleRef: Ref<HTMLHeadingElement>;
  /** A number beside the heading: the round's points so far, or left to give out. */
  aside?: string;
  children: ReactNode;
}) {
  return (
    <section className={`${panelClass} mt-3`} id={formId} aria-labelledby={`${formId}-title`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-bold text-text" id={`${formId}-title`} ref={titleRef} tabIndex={-1}>
          {title}
        </h2>
        {aside && <span className="text-[14px] font-semibold text-text2 tabular-nums">{aside}</span>}
      </div>
      <div className={formClass}>{children}</div>
    </section>
  );
}

/** Two-way or many-way choice buttons under their question, one pressed at a time. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; name: string; tone?: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <span className={labelClass} id={id}>
        {label}
      </span>
      <div className={segClass} role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`${segButtonClass} min-w-fit flex-1`}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
          >
            {/* A player's own colour can't be read on the pressed chip's blue fill. */}
            <span className={value === o.value ? undefined : o.tone} data-lint-input={o.tone ? true : undefined}>
              {o.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Delete and Cancel while a round is being fixed, then Add or Save. */
export function RoundActions({
  editing,
  onDelete,
  onCancel,
  onSave,
  addLabel,
  incomplete,
}: {
  editing: boolean;
  onDelete: () => void;
  onCancel: () => void;
  onSave: () => void;
  addLabel: string;
  /** Something is still to be entered, so the round can't be saved yet. */
  incomplete: boolean;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {editing && (
          <>
            <button type="button" className={quietButtonClass} onClick={onDelete}>
              Delete
            </button>
            <button type="button" className={quietButtonClass} onClick={onCancel}>
              Cancel
            </button>
          </>
        )}
        <button
          type="button"
          className={`${nextClass} min-h-12 flex-[1_1_100%] disabled:cursor-default disabled:opacity-50 min-[600px]:flex-none`}
          onClick={onSave}
          disabled={incomplete}
        >
          {editing ? 'Save' : addLabel}
        </button>
      </div>
    </>
  );
}

/** Every round so far, one row each (its number opens it to fix), and the totals. */
export function RoundsTable({
  round,
  names,
  rows,
  totals,
  editing,
  roundName,
  onEdit,
}: {
  /** What a round is called, as the table's first column. */
  round: string;
  names: readonly string[];
  rows: readonly (readonly number[])[];
  totals: readonly number[];
  editing: number | null;
  roundName: (index: number) => string;
  onEdit: (index: number) => void;
}) {
  return (
    <div className={`${panelClass} mt-3`}>
      <div className={sheetWrapClass}>
        <table className={sheetClass}>
          <caption className="sr-only">Scores by {round.toLowerCase()}</caption>
          <thead>
            <tr>
              <th scope="col" className={sheetCornerClass}>
                <span className="sr-only">{round}</span>
              </th>
              {names.map((n, i) => (
                <th key={i} scope="col" className={sheetHeadClass} data-lint-input>
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th scope="row" className={editing === r ? sheetEditRowHeadClass : sheetRowHeadClass}>
                  <button
                    type="button"
                    className="min-h-11 min-w-11 cursor-pointer rounded-lg border border-border bg-transparent font-semibold text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
                    aria-label={`Fix ${roundName(r).toLowerCase()}`}
                    onClick={() => onEdit(r)}
                  >
                    {r + 1}
                  </button>
                </th>
                {row.map((p, i) => (
                  <td key={i} className={editing === r ? sheetEditCellClass : sheetCellClass}>
                    {showScore(p)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={sheetTotalHeadClass}>
                Total
              </th>
              {totals.map((t, i) => (
                <td key={i} className={sheetTotalCellClass}>
                  {showScore(t)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** Undo last round (not while fixing one) and New game, the only button once won. */
export function RoundsFooter({
  undoLabel,
  onUndo,
  finished,
  onNewGame,
}: {
  /** Set while there is a round to take back and none is being fixed. */
  undoLabel: string | null;
  onUndo: () => void;
  finished: boolean;
  onNewGame: () => void;
}) {
  return (
    <div
      className={`flex gap-3 max-sm:pb-[env(safe-area-inset-bottom,0px)] ${finished ? winFootClass : 'mt-3 max-sm:mt-6'}`}
    >
      {undoLabel && (
        <button type="button" className={`${quietButtonClass} flex-1`} onClick={onUndo}>
          {undoLabel}
        </button>
      )}
      <button
        type="button"
        className={finished ? finishedNewGameClass : `${quietButtonClass} flex-1`}
        onClick={onNewGame}
      >
        New game
      </button>
    </div>
  );
}
