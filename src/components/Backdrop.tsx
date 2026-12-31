import type { MouseEventHandler } from 'react';

// Decorative mouse-dismiss div — Escape and the close button cover keyboard dismissal.
/** `sharp` leaves a phone's page unblurred, where the hero's turned row shows through it. */
export default function Backdrop({ onClick, sharp }: { onClick: MouseEventHandler<HTMLDivElement>; sharp?: boolean }) {
  return (
    <div
      className={`pick-backdrop absolute inset-0 cursor-pointer bg-black/50 sm:bg-black/60 sm:backdrop-blur-none ${sharp ? '' : 'backdrop-blur-[6px]'}`}
      aria-hidden="true"
      onClick={onClick}
    />
  );
}
