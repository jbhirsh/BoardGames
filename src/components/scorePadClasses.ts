import { padNextClass } from './formClasses';
import { choiceChipClass, tapTargetClass } from './sharedClasses';

/**
 * Shared by the score pads: panels, box rows, table choices, groups, choice buttons, Results. Phone
 * first: 44px controls or tap areas; wider only adds room. 12px between rows and panels, 16px
 * inside (20px wider), aligning content.
 */

const focusOutlineClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

/** A panel: a player's form, the standings, a round's entry, a sheet. */
export const panelClass =
  'overflow-hidden rounded-panel border border-border bg-surface p-4 shadow-(--shadow-md) sm:p-5';
/** The boxes in a panel, in a column. */
export const formClass = 'flex flex-col gap-3';
/** A row of a form: its label, then its box at the far end (which never shrinks). */
export const rowClass = 'flex items-center justify-between gap-3 [&>.sc-field]:flex-none';
/** A row's label: an icon or not, then its text. */
export const labelClass = 'flex items-center gap-2 text-[14px] font-medium text-text';
/** labelClass for a player's own box: its colour comes from the player's TEAM_TEXT instead. */
export const playerLabelClass = 'flex items-center gap-2 text-[14px] font-medium';
/** A muted note: what a row is worth, what a group comes to. */
export const noteClass = 'text-[14px] font-normal text-text3';
/** A box and what sits beside it. */
export const inputWrapClass = 'flex items-center gap-2 [&>.sc-field]:flex-none';

/** A box's frame. */
const boxFrameClass = 'rounded-control border-2 border-field bg-bg [transition:border-color_0.15s,box-shadow_0.15s]';
const boxTextClass = 'text-[16px] text-text outline-none';
/** 16px so iOS doesn't zoom: a pad has ten of these in a column. */
const inputClass = `min-h-11 ${boxFrameClass} ${boxTextClass} focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-bg2)]`;
/** A name's box; the caller sets where its text sits and how wide it grows. */
export const nameInputClass = `${inputClass} w-20 flex-1 px-2.5 py-2`;
/**
 * A number box, without spin buttons: desktop browsers keep their width, even hidden in Chrome,
 * shifting numbers 7px left. Digits ride high; --digit-nudge (ScorePadFrame) corrects for the font.
 */
const numberClass =
  '[appearance:textfield] pt-[calc(8px+var(--digit-nudge,0px))] pb-[calc(8px-var(--digit-nudge,0px))] text-center [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none';
/** A bare number box, without a unit; its width is the caller's. */
export const numberInputClass = `${inputClass} ${numberClass} px-2.5`;
/**
 * A unit box wraps an input sized to its text: "7 coins" centered on one baseline. The box labels
 * the input, so all 44px taps. 5.5em fits "107 VP" in wide fonts. Without content sizing: --chars
 * ch.
 */
export const fieldClass = `sc-field block w-[5.5em] overflow-hidden text-center text-[16px] leading-[normal] whitespace-nowrap ${boxFrameClass} focus-within:border-blue focus-within:shadow-[0_0_0_3px_var(--color-blue-bg2)]`;
/** The input inside a field (fieldClass). */
export const fieldInputClass = `${numberClass} ${boxTextClass} -mx-(--reach) min-h-10 w-[calc(var(--chars,1)*1ch+2*var(--reach))] px-(--reach) tabular-nums [--reach:6em] [transition:border-color_0.15s,box-shadow_0.15s] supports-[field-sizing:content]:field-sizing-content supports-[field-sizing:content]:w-auto`;

/**
 * Hands the pad on (Next, See results), or adds a round; filled. At the
 * end of its row, and on a phone the form's whole width, in reach of
 * either thumb.
 */
export const nextClass = `${padNextClass} ${tapTargetClass}`;
/** Save and a finished game's New game: nextClass, the full width of the pad on every screen. */
export const wideNextClass = `${nextClass} sm:w-full`;
/**
 * A finished pad on a phone fills the screen. The winner panel grows, and New game sits at the foot,
 * so it is never left floating (ci#399). Every wrapper round the panel takes winGrowClass.
 */
export const winGrowClass = 'max-sm:flex max-sm:flex-1 max-sm:flex-col';
/** The footer of a finished pad: at the foot of the screen, at least 24px below what's above. */
export const winFootClass = 'mt-3 max-sm:mt-auto max-sm:pt-6';
/** New game, and a round's Delete and Cancel: quiet. */
export const quietButtonClass =
  'min-h-11 cursor-pointer rounded-control border border-border bg-bg2 px-4 py-2 text-[14px] font-semibold text-text2 hover:bg-bg3 hover:text-text';
/** A finished game's New game beside Undo: filled like nextClass, sharing the row. */
export const finishedNewGameClass = `min-h-11 flex-1 cursor-pointer rounded-control bg-blue-fill px-4.5 py-2.5 text-[16px] font-semibold text-on-fill hover:not-disabled:brightness-108 ${focusOutlineClass}`;

/** What the whole table shares, above the players: the map played, the Kingdom, the players' names. */
export const setupClass = 'mb-3 flex min-w-0 flex-col gap-3 rounded-panel border border-border bg-surface p-4';
/** A line of help. */
export const hintClass = 'text-[14px] leading-normal text-text2';

/** A row of choice buttons, one pressed at a time. */
export const segClass = 'flex flex-wrap gap-2';
/** A choice button. */
export const segButtonClass = `${choiceChipClass} px-3.5`;
/** A checkbox row: the box, then its text and any note under it. */
export const checkClass =
  'flex min-h-11 cursor-pointer items-center gap-3 text-[14px] font-medium text-text [&>span]:flex [&>span]:flex-col';

/** The Results sheet's scroller: the players' columns scroll sideways on a phone. */
export const sheetWrapClass = 'overflow-x-auto';
export const sheetClass = 'w-full border-separate border-spacing-0 text-[14px] tabular-nums';
const cellClass = 'px-3 py-2.25 whitespace-nowrap';
const ruledClass = 'border-b border-border';
/** The category column stays put while the players' columns scroll. */
const stickyClass = 'sticky left-0 z-1';
/**
 * A player's column heading may wrap: a pair's ("Player 1 & Player 3") would overflow a 402px
 * phone.
 */
export const sheetHeadClass = `px-3 py-2.25 ${ruledClass} text-center align-bottom text-[14px] font-bold text-balance text-text`;
/** The empty cell over the category column. */
export const sheetCornerClass = `${sheetHeadClass} ${stickyClass} bg-surface`;
// A row heading's weight is the same in every row, the Total row's too.
const sheetRowHeadBaseClass = `${cellClass} ${stickyClass} text-left font-medium text-text`;
/** A category's heading, in the category column. */
export const sheetRowHeadClass = `${sheetRowHeadBaseClass} ${ruledClass} bg-surface`;
/** A row's heading, and its scores, while the round pad's form has that round open. */
export const sheetEditRowHeadClass = `${sheetRowHeadBaseClass} ${ruledClass} bg-blue-bg`;
/** A player's score in a category. */
export const sheetCellClass = `${cellClass} ${ruledClass} text-center text-text`;
export const sheetEditCellClass = `${sheetCellClass} bg-blue-bg`;
const totalRowClass = 'border-t-2 border-b border-border text-[16px]';
/** The Total row's heading, and each player's total in bold blue. */
export const sheetTotalHeadClass = `${sheetRowHeadBaseClass} ${totalRowClass} bg-surface`;
export const sheetTotalCellClass = `${cellClass} ${totalRowClass} text-center font-bold text-blue`;
/** The more a cell holds, under its score: "7 coins", "2 bags". */
export const sheetSubClass = 'block text-[12px] text-text3';
/** How a tie was broken, under the sheet. */
export const tieNoteClass = 'mt-3 text-[14px] text-text';

/**
 * Remembered-names dropdown (#626): box width, at least 224px so long names keep their ×. It grows toward the middle
 * from either column (`group/seat`, PlayerNames' grid).
 */
export const recentListClass =
  'absolute top-full z-10 mt-1 flex max-h-80 w-full min-w-56 flex-col overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 shadow-(--shadow-md) group-odd/seat:left-0 group-even/seat:right-0';
/** One remembered name's row: the name to pick, and its × to forget it. A long name wraps. */
export const recentRowClass = 'flex min-h-11 w-full shrink-0 items-center gap-2 rounded-lg';
/** A remembered name, the row's pick: its text is its whole name, which wraps rather than cutting off. */
export const recentNameClass =
  'min-h-11 min-w-0 flex-1 cursor-pointer rounded-lg py-2 pl-2.5 text-left text-[16px] wrap-anywhere text-text focus-visible:outline-2 focus-visible:outline-blue can-hover:hover:bg-bg2';
/** The × that forgets a name: the button is the row's own 44px, its circle drawn small inside it. */
export const recentForgetClass =
  'group/forget -mr-0.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-blue';
export const recentForgetDotClass =
  'grid size-6 place-items-center rounded-full bg-bg2 text-text2 can-hover:group-hover/forget:bg-bg3 can-hover:group-hover/forget:text-text';
/** The list's foot: a divider over Clear all. */
export const recentFootClass = 'mt-1 border-t border-border pt-1';
/** Clear all, in danger text. */
export const recentClearClass =
  'flex min-h-11 w-full cursor-pointer items-center rounded-lg px-2.5 text-[16px] text-danger-fg focus-visible:outline-2 focus-visible:outline-blue can-hover:hover:bg-bg2';

/** A key of the score sheet's: a digit, a floor space, or Next. */
export const keyClass =
  'grid min-h-11 cursor-pointer place-items-center rounded-control tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue active:brightness-90';
/** Next, or Done, on keyClass. */
export const nextKeyClass = 'bg-blue-fill text-[16px] font-semibold text-on-fill';
