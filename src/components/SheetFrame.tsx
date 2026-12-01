import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useModalSheet } from '../hooks/useModalSheet';
import Backdrop from './Backdrop';

/**
 * The frame the poll's sheets share (Start a poll, Who's voting, Add a game):
 * a sheet rising from the bottom of a phone and a centred dialog from `sm`
 * up, over a backdrop, as MoveSheet and BggMatchSheet are, with the same
 * keyboard handling (Escape and focus, useModalSheet); focus goes back to what
 * opened it when it closes.
 */
export default function SheetFrame({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useModalSheet(onClose);
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-panel border border-border bg-surface p-5 pb-7 shadow-(--shadow-dialog) sm:max-w-120 sm:rounded-panel"
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
