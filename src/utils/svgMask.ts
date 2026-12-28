/**
 * A drawing as a CSS mask-image, for scenery behind a page. The element's background colours it, so
 * a theme's token still can. `shapes` is the SVG's inside, in a view `width` by `height`.
 */
export const svgMask = (width: number, height: number, shapes: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${shapes}</svg>`,
  )}")`;
