/**
 * The list view's table (ListView, WishlistListView). Phone first: name, duration, actions; players
 * from 721px, description and tags from 901px (folded before), difficulty from 1081px.
 */

/** The table's frame: rounded corners that don't break the head's sticky position (clip-path, not overflow). */
export const tableWrapClass =
  'table-wrap rounded-panel border border-border shadow-(--shadow-sm) [clip-path:inset(0_round_var(--radius-panel))]';
/** The table. */
export const tableClass = 'games-list w-full table-auto border-collapse bg-surface';

/** A column header, pinned under the sticky filter bar (--thead-top, useStickyOffset). */
export const headCellClass =
  'sticky top-(--thead-top,91px) z-40 border-b border-border bg-bg2 px-3.5 py-2.5 text-left align-middle text-[12px] font-semibold tracking-[1px] whitespace-nowrap text-text3 uppercase first:pl-3.5 last:pr-3.5 sm:first:pl-5 sm:last:pr-5 xl:px-2.5 2xl:px-3.5';

// Row cell: tinted on hover, blue while open, briefly on a hero cover jump (jump-arrive).
const cellBaseClass =
  'border-b border-border px-2.5 py-2.75 align-middle [transition:background_0.14s] group-last-of-type/row:border-b-0 group-[.jump-arrive]/row:animate-row-arrive first:pl-3.5 last:pr-3.5 sm:p-2.5 sm:first:pl-4 sm:last:pr-5 xl:py-3 xl:first:pl-5 2xl:px-3.5';

/** A row's cell (its `tr` is a `group/row`), `open` while the row is. */
export function cellClass(open: boolean): string {
  return `${cellBaseClass} ${open ? 'bg-blue-tint/4' : 'group-hover/row:bg-row-hover'}`;
}

/** A game's name, in its cell and again inside it, over the folded description. */
export const nameClass = 'text-[16px] leading-[1.2] font-bold text-balance text-dark';
