/**
 * How a list row lays its keyword pills out in two equal columns and at most
 * two rows: which pills show, and which take a whole row. A pill too wide for
 * half the row (`cell`) takes a whole row, and so does one left alone on its
 * row; when some are left out the "+N" takes the next free half, or a whole
 * row (`moreFull`) when it would be alone on it.
 *
 * `widths` are the pills' own widths, in the order they are drawn.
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
      if (widths[i]! > cell + 0.5) {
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
