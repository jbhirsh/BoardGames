import { must } from '../../shared/must.ts';
/**
 * Keyword pills in two equal columns and two rows. Wide (`cell`) or lone pills take a row. "+N"
 * takes a free half or row (`moreFull`). `widths` are in draw order.
 */
export function gridLayout(
  widths: readonly number[],
  cell: number,
): { shown: number; full: ReadonlySet<number>; moreFull: boolean } {
  const lay = (k: number) => {
    const more = k < widths.length;
    const full = new Set<number>();
    let rows = 0;
    // The pill that has its row's left half and nothing beside it yet.
    let open: number | null = null;
    for (let i = 0; i < k; i++) {
      if (must(widths[i]) > cell + 0.5) {
        if (open !== null) full.add(open);
        open = null;
        full.add(i);
        rows++;
      } else if (open !== null) open = null;
      else {
        open = i;
        rows++;
      }
    }
    if (open !== null && !more) full.add(open);
    if (more && open === null) rows++;
    return { rows, full, moreFull: more && open === null };
  };
  let shown = 0;
  for (let k = 1; k <= widths.length; k++) if (lay(k).rows <= 2) shown = k;
  const { full, moreFull } = lay(shown);
  return { shown, full, moreFull };
}
