import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ClockIcon } from '../TimerIcons';
import { timerMainClass } from '../timerClasses';

/**
 * A panel's button row (#422): one full-width button. After a pick on a timer game: quiet Pick
 * again beside "Start the timer".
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
