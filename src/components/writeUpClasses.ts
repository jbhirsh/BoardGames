/**
 * The owner's Fill in box (FillInBox) and write-up sheet (WriteUpSheet):
 * the box under the owner's pencil and bin, and the sheet that rises from
 * the bottom on a phone and is a centred dialog from `sm` up, its header and
 * footer still while the sections scroll between them.
 */

/** The box: a quiet panel under the owner's buttons. */
export const fillInBoxClass = 'flex flex-col gap-2 rounded-control border border-border bg-bg2 px-3 py-2.5';
/** Its one line, folded, once there is nothing left to do. */
export const fillInFoldedClass = 'rounded-control border border-border bg-bg2 px-3 py-2 text-[12.5px] text-text2';
/** A row of the box: what it is, where it stands, and its button. */
export const fillInRowClass = 'flex flex-wrap items-center gap-x-3 gap-y-2';
/** A row's name. */
export const fillInNameClass = 'text-[13px] font-semibold text-text focus-visible:outline-none';
/** Where a row stands. */
export const fillInStateClass = 'min-w-0 flex-1 text-[12.5px] text-text2';

/** The sheet itself, the screen's width on a phone; it doesn't scroll, its middle does. */
export const sheetClass =
  'relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-panel border border-border bg-surface shadow-(--shadow-dialog) sm:max-w-140 sm:rounded-panel';
/** Its header: the title and the one Close. */
export const sheetHeadClass = 'flex items-center gap-3 border-b border-border px-4 py-3';
/** Its title. */
export const sheetTitleClass = 'mr-auto font-display text-[18px] leading-tight font-bold text-dark';
/** The sections, which scroll between the header and the footer. */
export const sheetBodyClass = 'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4';
/** What a footer button started (a refusal, a new draft coming), between the sections and the footer. */
export const sheetNoticeClass = 'border-t border-border px-4 pt-3';
/** Its footer along the bottom edge, above the safe area, in reach of a thumb. */
export const sheetFootClass =
  'flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]';
/** One section, its fields one above the other. */
export const sectionBoxClass = 'flex min-w-0 flex-col gap-1.5 rounded-control border border-border p-3';
/** A field's label beside its count of characters. */
export const labelRowClass = 'flex items-baseline justify-between gap-2';
/** How many characters a field has of the most it takes. */
export const countClass = 'text-[11.5px] text-text3 tabular-nums';
