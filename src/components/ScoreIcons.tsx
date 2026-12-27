// The score pad's icons: one 1.8px line style in category colors, so rows don't mix emoji and
// shapes.

const PATHS = {
  military: <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />,
  treasury: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4.5" />
    </>
  ),
  wonder: <path d="M3 20h18M5 20v-4h14v4M8 16v-4h8v4M10.5 12V8h3v4" />,
  civilian: <path d="M3 9l9-5 9 5zM5.5 9v9M10 9v9M14 9v9M18.5 9v9M3 20h18" />,
  commercial: (
    <path d="M4 10l1.5-5h13L20 10M4 10c0 3.5 5.3 3.5 5.3 0 0 3.5 5.4 3.5 5.4 0 0 3.5 5.3 3.5 5.3 0M5 11v9h14v-9M10 20v-5h4v5" />
  ),
  guilds: <path d="M6 3h12v12l-6 5-6-5zM9 8h6M9 11.5h6" />,
  science: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M7.3 15h9.4" />,
  // Science symbols with more card detail: stone tablet, drafting compass, cog.
  tablets: (
    <g transform="translate(0 0.75)">
      <path d="M5.5 21.5V7.5a6.5 6.5 0 0 1 13 0v14z" />
      <path
        d="M8.5 9.5h1.5M11.5 9.5h4M8.5 12.5h3.5M13.5 12.5h2M8.5 15.5h1.5M11.5 15.5h1.5M14.5 15.5h1M8.5 18.5h4"
        strokeWidth="1.4"
      />
    </g>
  ),
  compasses: (
    <>
      <path d="M12 1.5v2" />
      <circle cx="12" cy="5.5" r="2" />
      <path d="M10.9 7.2L6 20M13.1 7.2L18 20M6 20l-.6 2.3M18 20l.4 2.2" />
      <path d="M7.6 15.6c2.6 1.7 6.2 1.7 8.8 0" />
    </>
  ),
  gears: (
    <>
      <path
        d="M10.44 4.56L10.6 2.1h2.8l.16 2.46 2.6 1.08 1.85-1.63 1.98 1.98-1.63 1.85 1.08 2.6 2.46.16v2.8l-2.46.16-1.08 2.6 1.63 1.85-1.98 1.98-1.85-1.63-2.6 1.08-.16 2.46h-2.8l-.16-2.46-2.6-1.08-1.85 1.63-1.98-1.98 1.63-1.85-1.08-2.6-2.46-.16v-2.8l2.46-.16 1.08-2.6-1.63-1.85 1.98-1.98 1.85 1.63z"
        strokeWidth="1.5"
      />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="1.4" />
    </>
  ),
  // The one pad's rows (data/pads.ts).
  tile: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M12 7l5 5-5 5-5-5z" />
    </>
  ),
  rows: <path d="M4 6h16v3H4zM4 15h16v3H4z" />,
  columns: <path d="M6 4h3v16H6zM15 4h3v16h-3z" />,
  colors: (
    <>
      <circle cx="9" cy="10" r="5" />
      <circle cx="15" cy="10" r="5" />
      <circle cx="12" cy="15" r="5" />
    </>
  ),
  gem: <path d="M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 9L12 20l2.5-11" />,
  mask: (
    <path d="M3 8c3-1.5 6-1 9 .5C15 7 18 6.5 21 8c0 5-2.5 8-5 8-2 0-2.5-2-4-2s-2 2-4 2c-2.5 0-5-3-5-8zM7.5 11h2M14.5 11h2" />
  ),
  cards: <path d="M9 3h10v14H9zM9 7L5 8l2 13 9-2" />,
  battle: <path d="M5 4l14 14M19 4L5 18M15 20l5-5M9 20l-5-5" />,
  bruise: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8 12h8" />
    </>
  ),
  food: <path d="M3 16a9 9 0 0 1 18 0zM7 13.5h.01M12 11h.01M17 13.5h.01M3 19h18" />,
  star: <path d="M12 3l2.6 5.6 6.100.7-4.5 4.200 1.200 6-5.400-3-5.400 3 1.200-6-4.5-4.200 6.100-.7z" />,
  skull: (
    <>
      <path d="M5 10a7 7 0 0 1 14 0c0 2.5-1 4-3 5v4H8v-4c-2-1-3-2.5-3-5z" />
      <path d="M9 10.5h.01M15 10.5h.01M10.5 19v-2M13.5 19v-2" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4" />
    </>
  ),
  road: <path d="M5 19L19 5M9 21L21 9M3 15L15 3" />,
  // A crown with a jewel on each point and gems set in its band.
  winner: (
    <>
      <path d="M4 16.5L2.8 8.6l5.4 3.9L12 5.6l3.8 6.9 5.4-3.9L20 16.5z" />
      <rect x="4" y="16.5" width="16" height="4" rx=".8" />
      <circle cx="2.6" cy="6.9" r="1.3" />
      <circle cx="12" cy="3.6" r="1.3" />
      <circle cx="21.4" cy="6.9" r="1.3" />
      <circle cx="8" cy="18.5" r=".6" fill="currentColor" />
      <circle cx="12" cy="18.5" r=".6" fill="currentColor" />
      <circle cx="16" cy="18.5" r=".6" fill="currentColor" />
    </>
  ),
};

export type ScoreIconKind = keyof typeof PATHS;

/** A score pad's icon, 20px unless `className` sizes it (with any colour or margin). */
export function ScoreIcon({ kind, className = 'size-5' }: { kind: ScoreIconKind; className?: string }) {
  return (
    <svg
      className={`block flex-none ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[kind]}
    </svg>
  );
}
