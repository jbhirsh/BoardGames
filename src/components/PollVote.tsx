import { useEffect, useId, useRef, useState } from 'react';
import PollTick from './PollTick';
import VoterNames from './VoterNames';

/** How long a finger rests before the voters show. */
const HOLD_MS = 400;

/**
 * A vote tick and who voted. A phone writes the names beside the button; wider, they are a bubble, also read as its
 * description. iPhone Safari sends no context menu, so the hold is timed here.
 */
export default function PollVote({
  name,
  voters,
  ticked,
  onTick,
  wide,
  beside,
  masked = false,
}: {
  name: string;
  voters: string[];
  ticked: boolean;
  onTick: () => void;
  /** Fills its row (a card's footer). */
  wide?: boolean;
  /** The names show beside the button, as on a phone. */
  beside?: boolean;
  /** The voters are Clue characters, as someone voted anonymously. */
  masked?: boolean;
}) {
  const [show, setShow] = useState(false);
  /** A finger is down, and has not yet rested long enough. */
  const [holding, setHolding] = useState(false);
  /** The press that showed the voters, whose click must not tick. */
  const held = useRef(false);
  const id = useId();
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => {
      held.current = true;
      setShow(true);
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [holding]);
  const release = () => {
    setHolding(false);
    setShow(false);
  };
  if (beside) {
    const named = voters.length > 0;
    return (
      // A tick or a name is not a tap on the game around it.
      <span
        role="presentation"
        // The narrowest phones have no room beside a row's tick, so the names go under it.
        className={`flex items-center ${wide ? 'w-full gap-2' : 'gap-2 max-xs:flex-col-reverse max-xs:gap-1'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {named && <VoterNames voters={voters} masked={masked} inline={wide} />}
        <span className={wide && !named ? 'flex flex-1' : `flex flex-none ${wide ? 'w-28' : ''}`}>
          <PollTick count={voters.length} ticked={ticked} name={name} onTick={onTick} wide={wide} />
        </span>
      </span>
    );
  }
  return (
    // The handlers only watch the button inside, which is the control.
    <span
      role="presentation"
      className={`relative select-none [-webkit-touch-callout:none] ${wide ? 'w-full' : ''}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setShow(true)}
      onPointerLeave={release}
      onPointerDown={(e) => {
        held.current = false;
        if (e.pointerType === 'mouse' || voters.length === 0) return;
        setHolding(true);
      }}
      // A tick is a vote alone: the table row around it would open the game.
      onClick={(e) => e.stopPropagation()}
      onPointerUp={() => setHolding(false)}
      onPointerCancel={release}
      onClickCapture={(e) => {
        if (!held.current) return;
        held.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      // Tabbed to, not merely focused: a closing sheet hands focus back, and that bubble would stay.
      onKeyUp={(e) => e.key === 'Tab' && setShow(true)}
      onBlur={release}
      onKeyDown={(e) => {
        // iOS sends no click after a hold, which must not swallow the keyboard's.
        held.current = false;
        if (e.key === 'Escape') setShow(false);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        setShow(true);
      }}
    >
      <PollTick
        count={voters.length}
        ticked={ticked}
        name={name}
        onTick={onTick}
        wide={wide}
        describedBy={voters.length > 0 ? id : undefined}
      />
      {voters.length > 0 && (
        <span id={id} className="sr-only">
          Voted by {voters.join(', ')}
        </span>
      )}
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
