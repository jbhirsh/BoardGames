// The play log's icons (#627), sized by their class on a 16px grid. The ways to its stats and shelf are a fixed 20px.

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

/** A calendar: the log page with no plays yet. */
export function CalendarLineIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg className={`flex-none ${className}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.1" />
      <path d="M2 7h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

/** A winners' podium: the way to the play stats. */
export function PodiumIcon() {
  return (
    <svg className="size-5 flex-none" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M2 17v-5.500h5.300M7.3 17V8h5.400v9M12.7 13H18v4M1.5 17h17"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="4.3" r="1.8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** Boxes standing on a shelf, the last one leaning: the way to the dusty shelf. */
export function ShelvedIcon() {
  return (
    <svg className="size-5 flex-none" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M1.5 15.75h17M3.5 15.75V4.25h4v11.5M7.5 15.75v-8.5h3.5v8.5M12.5 6.25l3-1 3 10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
