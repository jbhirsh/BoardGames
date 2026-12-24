import SheetFrame from './SheetFrame';
import type { PreviewDetails } from '../utils/lookupNotice';
import PreviewCard from './PreviewCard';
import { adminButtonClass, adminMutedClass } from './formClasses';

interface Props {
  /** What was searched for, as the heading names it. */
  name: string;
  /** Every game BoardGameGeek has under the name, newest first. */
  matches: readonly PreviewDetails[];
  /** The BGG id the game has now, marked so the owner can see which card it is. */
  current?: number;
  onPick: (match: PreviewDetails) => void;
  onClose: () => void;
}

/**
 * "Which Container?": one card per BGG game of the name, with a use
 * button (change match, add, queue). A phone bottom sheet, else a dialog
 * like RandomPicker's, with its keys and focus return.
 */
export default function BggMatchSheet({ name, matches, current, onPick, onClose }: Props) {
  const sorted = [...matches].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.bggId - b.bggId);
  const count = sorted.length === 1 ? 'one game' : `${sorted.length} games`;
  return (
    <SheetFrame title={`Which ${name}?`} onClose={onClose}>
      <p className={adminMutedClass}>
        BoardGameGeek has {count} called {name}.
      </p>
      {sorted.map((m) => (
        <div key={m.bggId} className="flex flex-col gap-2">
          <PreviewCard details={m} className="mt-0" />
          <div className="flex items-center gap-2">
            <span className={`${adminMutedClass} mr-auto`}>
              BGG {m.bggId}
              {m.bggId === current ? ' · current' : ''}
            </span>
            <button
              type="button"
              className={adminButtonClass}
              aria-label={`Use ${m.name}${m.year === undefined ? '' : ` (${m.year})`}, BGG ${m.bggId}`}
              onClick={() => onPick(m)}
            >
              Use this one
            </button>
          </div>
        </div>
      ))}
    </SheetFrame>
  );
}
