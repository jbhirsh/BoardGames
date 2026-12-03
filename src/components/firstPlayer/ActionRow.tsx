import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ClockIcon } from '../TimerIcons';
import { timerMainClass } from '../timerClasses';

/**
 * A panel's button row (#422). Alone it is the panel's one button, full
 * width. After a pick, on a game that has a table timer, it holds that
 * button (quiet, as Pick again) beside a full-size "Start the timer" link to
 * the game's timer: the two things a table does next.
 */
export default function ActionRow({ timerHref, children }: { timerHref?: string; children: ReactNode }) {
  if (!timerHref) return children;
  return (
    <div className="grid grid-cols-2 gap-2">
      {children}
      <Link to={timerHref} className={timerMainClass}>
        <ClockIcon /> Start the timer
      </Link>
    </div>
  );
}
