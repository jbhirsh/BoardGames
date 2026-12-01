import { createPortal } from 'react-dom';
import { useModalSheet } from '../hooks/useModalSheet';
import Backdrop from './Backdrop';
import ToolIdeas from './ToolIdeas';
import {
  sheetBodyClass,
  sheetClass,
  sheetCloseClass,
  sheetEyebrowClass,
  sheetHeadClass,
  sheetNameClass,
  sheetTitleClass,
} from './writeUpClasses';

interface Props {
  gameId: string;
  name: string;
  /** What the run's tools job said, for the ideas to say why there are none. */
  note: string | null;
  onClose: () => void;
}

/**
 * The owner's tool ideas for a game on their own (#391), in the same sheet as
 * the write-up's, for a run that left no draft waiting (the draft was
 * discarded or never made): the Fill in box's tools line opens it. With a
 * draft waiting the ideas sit under its sections (WriteUpSheet) instead.
 */
export default function ToolIdeasSheet({ gameId, name, note, onClose }: Props) {
  const ref = useModalSheet(onClose);
  return createPortal(
    <div className="fixed inset-0 z-1000 flex items-end justify-center sm:items-center sm:p-6">
      <Backdrop onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`Tool ideas: ${name}`}
        tabIndex={-1}
        className={sheetClass}
      >
        <div className={sheetHeadClass}>
          <h3 className={sheetTitleClass} aria-label={`Tool ideas: ${name}`}>
            <span className={sheetEyebrowClass}>Tool ideas</span> <span className={sheetNameClass}>{name}</span>
          </h3>
          <button type="button" className={sheetCloseClass} onClick={onClose}>
            Close
          </button>
        </div>
        <div className={sheetBodyClass}>
          <ToolIdeas gameId={gameId} name={name} note={note} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
