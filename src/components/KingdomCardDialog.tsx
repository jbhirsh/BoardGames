import { createPortal } from 'react-dom';
import { useModalSheet } from '../hooks/useModalSheet';
import type { KingdomCardInfo } from '../utils/kingdomCards';
import Backdrop from './Backdrop';
import KingdomCard, { cardCornerClass } from './KingdomCard';
import { sheetMainClass, sheetQuietClass } from './formClasses';

/** One chosen Kingdom card up close, over the picker, to read, then keep or take out. */
export default function KingdomCardDialog({
  card,
  picture,
  onRemove,
  onClose,
}: {
  card: KingdomCardInfo;
  picture: string | undefined;
  onRemove: () => void;
  onClose: () => void;
}) {
  const ref = useModalSheet(onClose);
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-center justify-center p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`${card.title}, costs ${card.cost}`}
        tabIndex={-1}
        className="relative w-75 max-w-[calc((100dvh-8rem)*0.64)] transition-[transform,opacity] duration-250 ease-[ease-out] outline-none motion-reduce:transition-none sm:w-85 starting:translate-y-24 starting:scale-75 starting:opacity-0"
      >
        <div className={`shadow-(--shadow-dialog) ${cardCornerClass}`}>
          <KingdomCard card={card} picture={picture} words />
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onRemove} className={`${sheetQuietClass} text-danger-fg!`}>
            Remove
          </button>
          <button type="button" onClick={onClose} className={sheetMainClass}>
            Keep
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
