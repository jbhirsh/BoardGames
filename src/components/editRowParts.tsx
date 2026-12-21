import { tapTargetBorderedClass, tapTargetClass } from './sharedClasses';

// The pieces the edit sheet's rows share (EditSheetRows, CardsRow): the pill a row ends in, its row classes, and its icons.

const iconClass = 'size-5 flex-none text-text3';

export const bigSpinner = (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-6 animate-spin">
    <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
    <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** A pill's look at the width its words make: 32px drawn, 44px to tap, its words and icons centred on the pill (the 1px under them lifts the capitals' middle onto its middle). */
export const pillBaseClass = `flex h-8 flex-none cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-3 pb-px text-[14px] text-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-70 can-hover:hover:not-disabled:bg-bg3 ${tapTargetBorderedClass}`;
/** The same pill a little tighter, for a row that also has words to fit beside it (Regenerate). */
export const pillTightClass = pillBaseClass.replace('gap-2', 'gap-1').replace('px-3', 'px-2.5');

/** The small pill a row ends in (Draft, Find): one width, so the rows' pills line up. */
export const pillClass = `${pillBaseClass} w-30`;

/** An edit sheet row: 48px tall with one line or two, as tall as the Keywords row above the rest. */
export const rowClass = 'flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left';

// A row with something to open is tapped anywhere; its name and state are its keyboard and screen-reader way in, so no arrow is needed.
export const openRowClass = 'cursor-pointer can-hover:hover:bg-bg3/50';

// Its 44px touch target reaches past the name and state, up to the row's own height (the row itself is tapped anywhere).
export const wayInClass = `min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`;

export const labelClass = 'text-[14px] text-text';

export const stateClass = 'block truncate text-[12px] text-text2';

export const docIcon = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={iconClass}>
    <path
      d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** A four-pointed sparkle, drawn round its box's middle (12, 12) so it sits on the words beside it. */
export const sparkle = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-4">
    <path
      d="M12 5l1.8 5.2L19 12l-5.2 1.8L12 19l-1.8-5.2L5 12l5.2-1.8z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
);

const checkSvg = (className: string) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** A green check inside a row's words (Written, On the site): lifted 1.25px, as an inline svg sits on the baseline, below the capitals' middle. */
export const check = checkSvg('-ml-0.5 mr-1 relative -top-[1.25px] inline size-3.5 text-ok-fg');

/** The state line's marks (StatusLine's icon), each centred on its line: a green check (the same mark as `check`, as a flex item), an amber "!", a grey diamond and an amber dot. */
export const statusCheck = checkSvg('-mx-0.5 size-3.5 flex-none text-ok-fg');

export const statusAlert = (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="-mx-0.5 size-3.5 flex-none text-warn-fg">
    <path d="M8 3v6.5M8 12.5v.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const statusDiamond = (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="-mx-px size-3 flex-none text-text3">
    <path d="M8 1.5 14.5 8 8 14.5 1.5 8z" fill="currentColor" />
  </svg>
);

export const statusDot = <span aria-hidden="true" className="size-2 flex-none rounded-full bg-warn-fg" />;
