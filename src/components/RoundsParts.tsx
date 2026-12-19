import type { ReactNode, Ref } from 'react';
import { showScore } from '../utils/scoreInput';
import {
  finishedNewGameClass,
  formClass,
  hintClass,
  nextClass,
  panelClass,
  quietButtonClass,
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
} from './scorePadClasses';

// The parts the round pads share (RoundScorePad, ScoreboardPad): the panel a round is entered in, its buttons, the table of rounds so far, and the footer.

/** The panel a round is entered in: its heading (the round, or the one being fixed) and the form's rows. */
export function RoundForm({
  formId,
  title,
  titleRef,
  children,
}: {
  formId: string;
  title: string;
  titleRef: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <section className={`${panelClass} mt-3`} id={formId} aria-labelledby={`${formId}-title`}>
      <h2 className="mb-3 text-[16px] font-bold text-text" id={`${formId}-title`} ref={titleRef} tabIndex={-1}>
        {title}
      </h2>
      <div className={formClass}>{children}</div>
    </section>
  );
}

/** Delete and Cancel while a round is being fixed, then Add or Save, and what is missing under them. */
export function RoundActions({
  editing,
  onDelete,
  onCancel,
  onSave,
  addLabel,
  missing,
  formId,
}: {
  editing: boolean;
  onDelete: () => void;
  onCancel: () => void;
  onSave: () => void;
  addLabel: string;
  /** What is left to enter, when the round can't be saved yet. */
  missing: string | false;
  formId: string;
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
          disabled={missing !== false}
          aria-describedby={missing ? `${formId}-missing` : undefined}
        >
          {editing ? 'Save' : addLabel}
        </button>
      </div>
      {missing && (
        <p className={`${hintClass} text-right`} id={`${formId}-missing`}>
          {missing}
        </p>
      )}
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

/** Undo last round (while none is being fixed) and New game, which is the one button once the game is won. */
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
    <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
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
