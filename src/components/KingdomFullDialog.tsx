import { createPortal } from 'react-dom';
import { useId } from 'react';
import { useModalSheet } from '../hooks/useModalSheet';
import Backdrop from './Backdrop';
import { KINGDOM_SIZE } from '../utils/kingdomCards';
import { sheetMainClass } from './formClasses';

/**
 * Shown on an 11th Kingdom tap, over the picker. Escape, backdrop or Got it
 * close.
 */
export default function KingdomFullDialog({ onClose }: { onClose: () => void }) {
  const ref = useModalSheet(onClose);
  const titleId = useId();
  const bodyId = useId();
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-center justify-center p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        className="relative flex w-full max-w-80 flex-col gap-4 rounded-panel border border-border bg-surface p-5 shadow-(--shadow-dialog)"
      >
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="text-[16px] font-bold text-dark">
            That&apos;s {KINGDOM_SIZE} cards
          </h2>
          <p id={bodyId} className="text-[14px] text-text2">
            A Kingdom has {KINGDOM_SIZE} cards. Tap one you picked to put it back first.
          </p>
        </div>
        <button type="button" className={sheetMainClass} onClick={onClose}>
          Got it
        </button>
      </div>
    </div>,
    document.body,
  );
}
