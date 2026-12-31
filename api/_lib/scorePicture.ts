// What a score sheet's picture may be. A drawing comes from the database, so only the shapes and
// settings ours use pass. A script, style, link, outside file or words don't.
//
// Imports nothing: scripts/score-pictures.ts loads it under Node, which doesn't map `.js` to `.ts`.

/** The longest picture, in characters: twice our largest. */
const MOST = 12_000;

const SHAPES: ReadonlySet<string> = new Set([
  'svg',
  'g',
  'defs',
  'path',
  'rect',
  'circle',
  'ellipse',
  'clipPath',
  'linearGradient',
  'radialGradient',
  'stop',
]);
const SETTINGS: ReadonlySet<string> = new Set([
  'xmlns',
  'viewBox',
  'id',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'width',
  'height',
  'transform',
  'fill',
  'fill-opacity',
  'opacity',
  'offset',
  'clip-path',
  'stop-color',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
]);
const NAMESPACE = 'http://www.w3.org/2000/svg';

/** One tag: closing, its name, its settings, and whether it holds nothing. */
const TAG = /^<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z\d-]+="[^"<>&]*")*)\s*(\/?)>\s*/;
const SETTING = /(?<![a-zA-Z\d-])([a-zA-Z\d-]+)="([^"]*)"/g;

/** Whether a setting is one of ours, and its value points only inside the drawing. */
function isSafeSetting(name: string, value: string): boolean {
  if (!SETTINGS.has(name)) return false;
  if (name === 'xmlns') return value === NAMESPACE;
  return /^url\(#[\w-]+\)$/.test(value) || !/[:\\]|url/i.test(value);
}

/** Whether an opening tag is one of our shapes, an `<svg>` only outermost, with safe settings. */
const isSafeShape = (name: string, settings: string, outermost: boolean): boolean =>
  SHAPES.has(name) &&
  (name === 'svg') === outermost &&
  [...settings.matchAll(SETTING)].every(([, setting = '', value = '']) => isSafeSetting(setting, value));

/** Whether it is one whole `<svg>` of only our shapes, each closed in turn. */
function isSafeDrawing(svg: string): boolean {
  const open: string[] = [];
  let rest = svg;
  do {
    const tag = TAG.exec(rest);
    if (!tag) return false;
    const [whole, closes, name = '', settings = '', empty] = tag;
    if (closes) {
      if (open.pop() !== name || settings || empty) return false;
    } else {
      if (!isSafeShape(name, settings, open.length === 0)) return false;
      if (!empty) open.push(name);
    }
    rest = rest.slice(whole.length);
  } while (open.length > 0);
  return rest === '';
}

/** A WebP in base64: `RIFF`, any size, then `WEBP`. */
const PAINTING = /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]{5}[A-Za-z0-9+/]XRUJQ[A-Za-z0-9+/]+={0,2}$/;

/** The longest whole Dominion card. All 52 have to fit in one answer, which Vercel holds to 4.5 MB. */
const MOST_CARD = 80_000;

/** Whether a whole Dominion card is safe to answer: a WebP. */
export const isSafeCard = (image: string): boolean => image.length <= MOST_CARD && PAINTING.test(image);

/** Whether a picture is a WebP, of any length. */
export const isWebp = (image: string): boolean => PAINTING.test(image);

/** Whether a picture is safe to save and to answer: a drawing of our shapes, or a WebP. */
export function isSafePicture(image: string): boolean {
  if (image.length > MOST) return false;
  return image.startsWith('<') ? isSafeDrawing(image) : PAINTING.test(image);
}
