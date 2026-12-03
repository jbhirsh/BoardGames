import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useModalSheet } from '../hooks/useModalSheet';
import Backdrop from './Backdrop';
import { tapTargetClass } from './sharedClasses';

interface Props {
  /** The sheet's heading, which also names the dialog. */
  title: string;
  children: ReactNode;
  /** Closes the sheet: Done, the ✕, Escape and a tap on the dimmed page all call it. */
  onClose: () => void;
  /** Whether the sheet ends in a Done button; a sheet whose own buttons settle it (Approve, Turn down) has none. */
  done?: boolean;
}

/**
 * The sheet the owner's edit rows open (Box art, Keywords): a heading with a
 * ✕, what the row edits, and one Done button. Nothing here saves; the sheet
 * only edits what the form around it holds, which Save then sends, so Done
 * and the ✕ do the same thing. A sheet rising from the bottom on a phone and
 * a centred dialog from `sm` up, with the keyboard handling every sheet
 * shares (useModalSheet); focus goes back to the row that opened it.
 */
export default function PickerSheet({ title, children, onClose, done = true }: Props) {
  const ref = useModalSheet(onClose);
  const titleId = useId();
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full flex-col overflow-y-auto overscroll-contain rounded-t-panel border border-border bg-surface px-4 pt-2 pb-6 shadow-(--shadow-dialog) sm:max-w-120 sm:rounded-panel sm:pt-4"
      >
        <span className="mx-auto mb-3 h-1 w-9 flex-none rounded-full bg-border2 sm:hidden" aria-hidden="true" />
        <div className="mb-3 flex h-8 flex-none items-center justify-between">
          <h3 id={titleId} className="font-display text-[16px] font-bold text-dark">
            {title}
          </h3>
          <button
            type="button"
            className={`flex size-6 cursor-pointer items-center justify-center rounded-full bg-bg2 text-text2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
        {done && (
          <button
            type="button"
            className="mt-4 h-11 w-full flex-none cursor-pointer rounded-lg bg-blue-fill text-[16px] font-semibold text-on-fill hover:bg-blue-fill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            onClick={onClose}
          >
            Done
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
