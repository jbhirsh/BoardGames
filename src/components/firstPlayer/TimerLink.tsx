import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useHelperTimer } from '../../context/helperTimerValue';

/** "Start the timer" after a pick: the timer page, or inside the Rule Helper its Timer tab (#912). */
export default function TimerLink({
  to,
  className,
  children,
  ...rest
}: {
  to: string;
  className: string;
  children: ReactNode;
  'data-lint-ok'?: string;
}) {
  const helper = useHelperTimer();
  if (helper) {
    return (
      <button type="button" className={className} onClick={helper.openTab} {...rest}>
        {children}
      </button>
    );
  }
  return (
    <Link to={to} className={className} {...rest}>
      {children}
    </Link>
  );
}
