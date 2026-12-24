// A source page on chips and aloud: one, or both for a page-break quote (#594).

/** The chip's text: `p.9`, or `pp. 9–10`. */
export const pageLabel = (page: number, endPage?: number): string =>
  endPage === undefined ? `p.${page}` : `pp. ${page}–${endPage}`;

/** The same for a screen reader: `page 9`, or `pages 9 to 10`. */
export const pageSpoken = (page: number, endPage?: number): string =>
  endPage === undefined ? `page ${page}` : `pages ${page} to ${endPage}`;
