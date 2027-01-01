import type { ReactNode } from 'react';

/** The table timer's and the picker's small line icons, 15px, in the text's colour. */
function icon(paths: ReactNode, size = 15, strokeWidth = 1.8) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths}
    </svg>
  );
}

/** Two arrows outward: opens something in full. */
export const GrowIcon = () => icon(<path d="M9.5 2.5h4v4M13.5 2.5l-4.75 4.75M6.5 13.5h-4v-4M2.5 13.5l4.75-4.75" />);
/** A right arrow, the card's Play. */
export const ArrowRightIcon = () => icon(<path d="M3 8h10M9 4l4 4-4 4" />);
export const ResetIcon = ({ size }: { size?: number } = {}) =>
  icon(
    <>
      <path d="M3 8a5 5 0 1 0 1.6-3.7" />
      <path d="M3 2.5v3h3" />
    </>,
    size,
  );
export const NextIcon = () =>
  icon(
    <>
      <path d="M3 3v10l7-5z" fill="currentColor" />
      <path d="M13 3v10" />
    </>,
  );
/** Filled icons are stroked too (1.8px fattens them); `thin` drops the stroke for small pills. */
export const PauseIcon = ({ thin }: { thin?: boolean } = {}) =>
  thin
    ? icon(
        <>
          <rect x="3.8" y="2.6" width="2.8" height="10.8" rx="1" fill="currentColor" />
          <rect x="9.4" y="2.6" width="2.8" height="10.8" rx="1" fill="currentColor" />
        </>,
        14,
        0,
      )
    : icon(
        <>
          <rect x="3" y="2" width="3.4" height="12" rx="1" fill="currentColor" />
          <rect x="9.6" y="2" width="3.4" height="12" rx="1" fill="currentColor" />
        </>,
      );
export const PlayIcon = ({ thin }: { thin?: boolean } = {}) =>
  thin
    ? icon(<path d="M4.5 3v10l8-5z" fill="currentColor" />, 14, 0.8)
    : icon(<path d="M1.5 2v12l9-6z" fill="currentColor" />);
export const ClockIcon = () =>
  icon(
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.2 1.5" />
    </>,
  );
export const PersonIcon = () =>
  icon(
    <>
      <circle cx="8" cy="5" r="2.6" />
      <path d="M3 13.5c.5-2.7 2.5-4 5-4s4.5 1.3 5 4" />
    </>,
  );
export const PeopleIcon = () =>
  icon(
    <>
      <circle cx="6" cy="5.5" r="2.3" />
      <path d="M1.8 13c.4-2.4 2-3.6 4.2-3.6s3.8 1.2 4.2 3.6" />
      <circle cx="11.5" cy="6.2" r="1.8" />
      <path d="M11.5 9.6c1.5.1 2.5 1 2.8 3" />
    </>,
  );
export const ListIcon = () =>
  icon(
    <>
      <path d="M5 4h8M5 8h8M5 12h8" />
      <circle cx="2.3" cy="4" r=".6" />
      <circle cx="2.3" cy="8" r=".6" />
      <circle cx="2.3" cy="12" r=".6" />
    </>,
  );
export const CheckIcon = () => icon(<path d="M3 8.5l3.2 3.2L13 4.8" />, 16);
export const DownIcon = () => icon(<path d="M4 6l4 4 4-4" />, 12);

/** A dice: a random pick of who starts. */
export const DiceIcon = () =>
  icon(
    <>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
      <circle cx="6" cy="6" r=".6" fill="currentColor" />
      <circle cx="10" cy="6" r=".6" fill="currentColor" />
      <circle cx="6" cy="10" r=".6" fill="currentColor" />
      <circle cx="10" cy="10" r=".6" fill="currentColor" />
    </>,
  );
