import { createPortal } from 'react-dom';
import { useId } from 'react';
import { useModalSheet } from '../hooks/useModalSheet';
import Backdrop from './Backdrop';

interface Props {
  /** The game, as the warning names it. */
  name: string;
  busy: boolean;
  onDelete: () => void;
  onKeep: () => void;
}

const buttonClass =
  'h-11 w-full cursor-pointer rounded-xl border px-4 text-[16px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60';

/**
 * The warning the edit sheet's Delete opens: a small centred dialog over the
 * sheet that names the game and what goes with it, with Keep it first and
 * Delete in red. Escape, a tap on the dimmed sheet and Keep it all keep the game.
 */
export default function ConfirmDeleteDialog({ name, busy, onDelete, onKeep }: Props) {
  const ref = useModalSheet(onKeep);
  const titleId = useId();
  const bodyId = useId();
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-center justify-center p-6">
      <Backdrop onClick={onKeep} />
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className="relative flex w-full max-w-80 flex-col gap-4 rounded-panel border border-border bg-surface p-5 shadow-(--shadow-dialog)"
      >
        <div className="flex flex-col gap-1.5">
          <h3 id={titleId} className="text-[16px] font-bold text-dark">
            Delete {name}?
          </h3>
          <p id={bodyId} className="text-[14px] text-text2">
            Its rulebook, box art and write-up go with it. This can&apos;t be undone.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" className={`${buttonClass} border-border bg-bg text-dark`} onClick={onKeep}>
            Keep it
          </button>
          <button
            type="button"
            className={`${buttonClass} border-danger-fill bg-danger-fill text-on-fill`}
            disabled={busy}
            onClick={onDelete}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
