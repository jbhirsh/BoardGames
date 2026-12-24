// When the service worker (src/sw/sw.ts) saves each file of the build for
// offline use. vite.config.ts sorts the build's output with this and writes
// the lists into sw.js.

/**
 * pdf.js files needed offline under /pdfjs/: JPEG 2000 (openjpeg), JBIG2/CCITT (jbig2), ICC (qcms)
 * and CMYK profile. Standard fonts aren't fetched: pdf.js needs its own only for Symbol and ZapfDingbats, which every rulebook embeds.
 */
export const PDFJS_DECODERS: readonly string[] = [
  'wasm/openjpeg.wasm',
  'wasm/jbig2.wasm',
  'wasm/qcms_bg.wasm',
  'iccs/CGATS001Compat-v2-micro.icc',
];

/** When a file of the build is saved for offline use. */
export type SavedWhen =
  /** At install: the app, every page's code included, so each page works offline after one visit. */
  | 'install'
  /**
   * With the first saved rulebook: pdf.js worker and decoders, only for readers and larger than the
   * app's code.
   */
  | 'reader'
  /** When fetched, if ever: the runtime cache. */
  | 'fetched';

/**
 * When dist/ file `name` is saved. A script emitted as asset is a worker (Vite builds them
 * separately); pdf.js's is the only one.
 */
export function savedWhen(name: string, type: 'chunk' | 'asset'): SavedWhen {
  if (name.startsWith('pdfjs/')) return PDFJS_DECODERS.includes(name.slice('pdfjs/'.length)) ? 'reader' : 'fetched';
  if (type === 'asset' && name.endsWith('.js')) return 'reader';
  return 'install';
}
