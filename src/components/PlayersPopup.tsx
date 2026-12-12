import { useState } from 'react';
import SheetFrame from './SheetFrame';
import { sheetMainClass } from './formClasses';
import { ChevronIcon } from './Icons';
import { choiceChipClass } from './sharedClasses';

const focusClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';
// Literal class names, so Tailwind finds them.
const columns = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4'] as const;

/**
 * "How many are playing?" as a pop-up in the middle of the screen, over the
 * dimmed page, on a phone and a desktop alike: tapping a count marks it and
 * Save keeps it. Escape, the ✕ and a tap on the dim close it with nothing
 * chosen (useModalSheet).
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
  const [draft, setDraft] = useState(players);
  return (
    <SheetFrame
      title="How many are playing?"
      onClose={onClose}
      centered
      footer={
        <button type="button" className={sheetMainClass} disabled={draft === null} onClick={() => onSave(draft!)}>
          Save
        </button>
      }
    >
      <div role="group" aria-label="Players" className={`grid gap-2 ${columns[Math.min(counts.length, 4) - 1]}`}>
        {counts.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === draft}
            onClick={() => setDraft(n)}
            className={choiceChipClass}
          >
            {n}
          </button>
        ))}
      </div>
    </SheetFrame>
  );
}

/**
 * The table's count under the title, with a pencil that opens the pop-up
 * again ("Choose players" while none is chosen). Its text is the height of its
 * line, the tap area around it 44px, as the saved table's Change line.
 */
export function PlayersChange({ players, onClick }: { players: number | null; onClick: () => void }) {
  const text = players === null ? 'Choose players' : `${players} ${players === 1 ? 'player' : 'players'}`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Change: ${text}`}
      className={`relative -ml-0.5 inline-flex h-5 cursor-pointer items-center gap-1.5 text-[14px] leading-5 font-semibold text-blue after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] ${focusClass}`}
    >
      {text}
      <ChevronIcon />
    </button>
  );
}
