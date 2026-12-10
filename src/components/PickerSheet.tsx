import type { ReactNode } from 'react';
import SheetFrame from './SheetFrame';
import { sheetMainClass } from './formClasses';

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
  return (
    <SheetFrame
      title={title}
      onClose={onClose}
      footer={
        done ? (
          <button type="button" className={sheetMainClass} onClick={onClose}>
            Done
          </button>
        ) : undefined
      }
    >
      {children}
    </SheetFrame>
  );
}
