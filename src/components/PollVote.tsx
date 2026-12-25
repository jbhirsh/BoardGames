import { useState } from 'react';
import PollTick from './PollTick';

/** A vote tick with a voters' bubble on hover or phone press-and-hold. */
export default function PollVote({
  name,
  voters,
  ticked,
  onTick,
  wide,
}: {
  name: string;
  voters: string[];
  ticked: boolean;
  onTick: () => void;
  /** Fills its row (a card's footer). */
  wide?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <span
      className={`relative ${wide ? 'w-full' : ''}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setShow(true)}
      onPointerLeave={() => setShow(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        setShow(true);
      }}
    >
      <PollTick count={voters.length} ticked={ticked} name={name} onTick={onTick} wide={wide} />
      {show && voters.length > 0 && (
        <span
          role="tooltip"
          data-lint-input
          className={`absolute ${wide ? 'left-1/2 -translate-x-1/2' : 'right-0'} bottom-full z-20 mb-1 w-max max-w-40 rounded-control border border-border bg-surface2 px-2.5 py-1.5 text-[12px] font-semibold text-blue shadow-(--shadow-md)`}
        >
          {voters.join(', ')}
        </span>
      )}
    </span>
  );
}
