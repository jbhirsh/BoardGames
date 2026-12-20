import { useState } from 'react';
import PollTick from './PollTick';

/**
 * A poll game's vote tick with a bubble over it that names who voted: shown on
 * hover with a mouse, or on a press and hold on a phone (the context menu).
 */
export default function PollVote({
  name,
  voters,
  ticked,
  onTick,
}: {
  name: string;
  voters: string[];
  ticked: boolean;
  onTick: () => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <span
      className="relative"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setShow(true)}
      onPointerLeave={() => setShow(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        setShow(true);
      }}
    >
      <PollTick count={voters.length} ticked={ticked} name={name} onTick={onTick} />
      {show && voters.length > 0 && (
        <span
          role="tooltip"
          data-lint-input
          className="absolute right-0 bottom-full z-20 mb-1 w-max max-w-40 rounded-control border border-border bg-surface2 px-2.5 py-1.5 text-[12px] font-semibold text-blue shadow-(--shadow-md)"
        >
          {voters.join(', ')}
        </span>
      )}
    </span>
  );
}
