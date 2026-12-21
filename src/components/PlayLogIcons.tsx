// The play log's icons (#627): drawn on a 16px grid, sized by their class.

/** The arrow at a row's end that opens something: its play, its game, a sheet. */
export function ArrowRightSmallIcon({ className = 'size-4 text-text3' }: { className?: string }) {
  return (
    <svg className={`flex-none ${className}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6 3.5 10.5 8 6 12.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A calendar with a plus on it: Log a play, in a game's pop-up. */
export function CalendarPlusIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg className={`flex-none ${className}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3M8 8.5v3.5M6.25 10.25h3.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A calendar: the pop-up's last played line, and the log page with no plays yet. */
export function CalendarLineIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg className={`flex-none ${className}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.1" />
      <path d="M2 7h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}
