// Plans page highlights: search matches (current stronger) and the citation passages. Apart from the
// text layer, so overlaps test without pdf.js.

import { piecesOf, type Match, type PageText, type TextRun } from './pdfSearch';

/** A stretch of one item's text to mark, as [from, to) offsets into its str. */
export interface Marked {
  from: number;
  to: number;
  className: string;
  /** Whether this is (part of) the current match, which the reader scrolls to. */
  isCurrent: boolean;
}

/**
 * Marks per item index, in text order; items as matches reach them (first current is its start),
 * then passage-only. A passage fills gaps only, keeping matches and the passages before it.
 */
export function planMarks(
  page: PageText,
  runs: readonly TextRun[],
  matches: readonly Match[],
  current: Match | null,
  quoted: readonly Match[],
): Map<number, Marked[]> {
  const byItem = new Map<number, Marked[]>();
  for (const match of matches) {
    const className = match === current ? 'pdf-hit pdf-hit--current' : 'pdf-hit';
    for (const { item, from, to } of piecesOf(page, runs, match)) {
      byItem.set(item, [...(byItem.get(item) ?? []), { from, to, className, isCurrent: match === current }]);
    }
  }
  for (const piece of quoted.flatMap((passage) => piecesOf(page, runs, passage))) {
    const hits = byItem.get(piece.item) ?? [];
    const cited: Marked[] = [];
    let from = piece.from;
    for (const hit of [...hits, { from: piece.to, to: piece.to }].sort((a, b) => a.from - b.from)) {
      const to = Math.min(hit.from, piece.to);
      if (to > from) cited.push({ from, to, className: 'pdf-hit pdf-hit--cited', isCurrent: false });
      from = Math.max(from, hit.to);
    }
    byItem.set(piece.item, [...hits, ...cited]);
  }
  for (const marks of byItem.values()) marks.sort((a, b) => a.from - b.from);
  return byItem;
}
