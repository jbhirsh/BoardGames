// The review sheet's button classes.
import { tapTargetClass } from './sharedClasses';

const buttonBase =
  'min-w-0 flex-1 cursor-pointer border px-3 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:opacity-60';
/** A part's own Discard and Approve: 32px to look at, with a 44px tap area around each. */
const buttonClass = `rounded-lg ${buttonBase}`;
export const partButtonClass = `h-8 ${buttonClass} ${tapTargetClass}`;
/** Discard and Edit as one split button: Discard on the left, Edit on the right, sharing one edge. */
export const splitLeftClass = `flex h-8 w-11 shrink-0 items-center justify-center rounded-l-lg px-0! ${buttonBase} ${tapTargetClass}`;
export const splitRightClass = `flex h-8 w-11 shrink-0 items-center justify-center rounded-r-lg border-l-0! pr-0! pl-[1.5px]! ${buttonBase} ${tapTargetClass}`;
/** The pinned Discard all and Approve all: 32px to look at, with a 44px tap area. */
export const footButtonClass = `h-8 ${buttonClass} ${tapTargetClass}`;
