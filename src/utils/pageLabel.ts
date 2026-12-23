// How a source's page is written on its chip and said aloud: one page, or both
// pages of a quote that a page break cuts (#594).

/** The chip's text: `p.9`, or `pp. 9–10`. */
export const pageLabel = (page: number, endPage?: number): string =>
  endPage === undefined ? `p.${page}` : `pp. ${page}–${endPage}`;

/** The same for a screen reader: `page 9`, or `pages 9 to 10`. */
export const pageSpoken = (page: number, endPage?: number): string =>
  endPage === undefined ? `page ${page}` : `pages ${page} to ${endPage}`;
