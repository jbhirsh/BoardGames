// The play log's pieces (#627) that its sheet, its page and a game's pop-up share.

/** A box of rows, one line between each (the play sheet's Date, Players and Winner; the game picker's games). */
export const rowsBoxClass = 'divide-y divide-border rounded-xl border border-border bg-surface';

/** A row of the play sheet that opens a sheet or the date picker: its label, then what it holds, then an arrow. */
export const playRowClass =
  'flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2';

/** A row's label (Date, Players). */
export const playRowLabelClass = 'flex-none text-[14px] text-text';

/** What a row holds, to the right of its label; it wraps, never cut short. */
export const playRowValueClass =
  'flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-1 text-right text-[14px] text-text2';

/** The log's caption beside a heading ("9 plays") and its month headings. */
export const playCaptionClass = 'text-[12px] tracking-[1.5px] whitespace-nowrap text-text3 uppercase';
