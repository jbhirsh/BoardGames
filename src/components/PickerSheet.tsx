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
  /** The width from `sm` up, as SheetFrame's. */
  size?: 'md' | 'lg';
}

/**
 * The sheet for Box art and Keywords: heading, ✕, content, Done. Save is the
 * form's, so Done and ✕ match. Bottom sheet or dialog, useModalSheet keys,
 * focus returns to the row.
 */
export default function PickerSheet({ title, children, onClose, done = true, size }: Props) {
  return (
    <SheetFrame
      title={title}
      onClose={onClose}
      size={size}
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
