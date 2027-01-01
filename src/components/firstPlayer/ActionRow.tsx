import type { ReactNode } from 'react';
import { ClockIcon } from '../TimerIcons';
import { timerMainClass } from '../timerClasses';
import TimerLink from './TimerLink';

/**
 * A panel's button row (#422): one full-width button. After a pick on a timer game: quiet Pick
 * again beside "Start the timer".
 */
export default function ActionRow({ timerHref, children }: { timerHref?: string; children: ReactNode }) {
  if (!timerHref) return children;
  return (
    <div className="grid grid-cols-2 gap-2">
      {children}
      <TimerLink to={timerHref} className={timerMainClass}>
        <ClockIcon /> Start the timer
      </TimerLink>
    </div>
  );
}
