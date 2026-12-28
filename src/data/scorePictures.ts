// The score sheets' picture library, as the games query answers it. Each is only ever an image's
// address, where a browser runs no script and loads nothing else.

/** A picture as answered: an SVG drawing's text, or a WebP painting's data address. */
interface AnsweredPicture {
  name: string;
  image: string;
  dark?: string | null | undefined;
  framed: boolean;
}

/** A picture, as its image's address. */
interface ScorePicture {
  src: string;
  /** Shown instead on a dark page. */
  dark?: string;
  /** A square of painted art, which takes a border. */
  framed: boolean;
}

export type ScorePictures = ReadonlyMap<string, ScorePicture>;

/** An image's address: a drawing's SVG made one, or a painting's own. */
const addressOf = (image: string) =>
  image.startsWith('<svg') ? `data:image/svg+xml,${encodeURIComponent(image)}` : image;

/** The answer's pictures, by name. */
export const readPictures = (answered: readonly AnsweredPicture[]): ScorePictures =>
  new Map(
    answered.map(({ name, image, dark, framed }) => [
      name,
      { src: addressOf(image), ...(dark ? { dark: addressOf(dark) } : {}), framed },
    ]),
  );
