import { SCORE_PICTURES } from '../../../test-fixtures/scorePictures';

/** A tiny image of its own, of the same kind: a drawing's SVG, or a painting's data address. */
const small = (name: string, image: string) =>
  image.startsWith('<svg') ? `<svg><title>${name}</title></svg>` : `data:image/webp;base64,${btoa(name)}`;

/**
 * The picture library a page's test answers, each image a few characters. jsdom reads every address
 * a page draws, and the real ones took a tenth of a score sheet's time.
 */
export const SMALL_PICTURES = SCORE_PICTURES.map((p) => ({
  ...p,
  image: small(p.name, p.image),
  dark: p.dark && small(`${p.name}, dark`, p.dark),
}));
