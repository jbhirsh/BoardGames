import { useRef, useState, type ReactNode } from 'react';
import { present } from '../../shared/must.ts';
import { TimerRowContext, useHelperTimer } from '../context/helperTimerValue';
import { PauseIcon, PlayIcon, ResetIcon, GrowIcon } from './TimerIcons';
import { compactMainClass } from './formClasses';
import { quietIconClass } from './sharedClasses';

/** A timer's words in a rule (#912): the icons' dotted line, and a tap opens a small timer. */
export function TimerWord({ words, open, onToggle }: { words: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="relative cursor-pointer underline decoration-text3 decoration-dotted decoration-1 underline-offset-4 after:absolute after:inset-x-[min(0px,calc(50%-22px))] after:-inset-y-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
    >
      {words}
    </button>
  );
}

/** The small timer under a rule: the time, Reset, the Timer tab and Start. */
export function InlineTimer() {
  // Only a rule read inside a helper with a countdown opens one.
  const helper = present(useHelperTimer());
  const main = useRef<HTMLButtonElement>(null);
  const { status } = helper.timer.timer;
  const running = status === 'running';
  return (
    <div
      role="presentation"
      onClick={(e) => e.stopPropagation()}
      className="mt-2 mb-1 flex h-13 items-center gap-1 rounded-control border border-border bg-bg2 pr-2 pl-4"
    >
      <span
        role="timer"
        aria-label="Time left"
        className={`mr-auto text-[22px] leading-none font-bold tabular-nums ${status === 'idle' ? 'text-text2' : 'text-text'}`}
      >
        {helper.time}
      </span>
      {status !== 'idle' && (
        <button
          type="button"
          className={quietIconClass}
          aria-label="Reset the timer"
          onClick={() => {
            helper.timer.reset();
            // Reset goes away with the press, so focus moves to Start.
            present(main.current).focus();
          }}
        >
          <ResetIcon />
        </button>
      )}
      <button type="button" className={quietIconClass} aria-label="Open the Timer tab" onClick={helper.openTab}>
        <GrowIcon />
      </button>
      <button ref={main} type="button" className={`${compactMainClass} ml-3 w-24 px-0!`} onClick={helper.toggle}>
        {running ? <PauseIcon /> : <PlayIcon />}
        {running ? 'Pause' : status === 'paused' ? 'Resume' : 'Start'}
      </button>
    </div>
  );
}

/** A rule's row (an `li`). A tap on its timer words opens the timer under the whole row. */
export function TimerRow({
  className,
  inner,
  indent = 'pl-4',
  below,
  children,
}: {
  className?: string;
  /** The row's own layout, inside the `li`. */
  inner: string;
  /** Where the timer starts, under the row's words. */
  indent?: string;
  /** What else the row has open under it, past its timer. */
  below?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <TimerRowContext value={{ open, toggle: () => setOpen(!open) }}>
      <li className={className}>
        <div className={inner}>{children}</div>
        {open && (
          <div className={`pr-4 pb-2 *:mt-0 ${indent}`}>
            <InlineTimer />
          </div>
        )}
        {below}
      </li>
    </TimerRowContext>
  );
}
