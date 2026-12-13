import SheetFrame from './SheetFrame';
import { choiceChipClass } from './sharedClasses';

// Literal class names, so Tailwind finds them.
const columns = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4'] as const;

/**
 * "How many are playing?" as a pop-up in the middle of the screen, over the
 * dimmed page, on a phone and a desktop alike: tapping a count keeps it and
 * closes. Escape, the ✕ and a tap on the dim close it with nothing chosen
 * (useModalSheet).
 */
export default function PlayersPopup({
  counts,
  players,
  onSave,
  onClose,
}: {
  counts: readonly number[];
  /** The count chosen now, or null. */
  players: number | null;
  onSave: (n: number) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame title="How many are playing?" onClose={onClose} centered>
      <div role="group" aria-label="Players" className={`grid gap-2 ${columns[Math.min(counts.length, 4) - 1]}`}>
        {counts.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === players}
            onClick={() => onSave(n)}
            className={choiceChipClass}
          >
            {n}
          </button>
        ))}
      </div>
    </SheetFrame>
  );
}
