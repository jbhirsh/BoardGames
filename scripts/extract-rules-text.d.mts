// Types for extract-rules-text.mjs, which is plain JavaScript so Node runs it
// as it stands: just what scripts/index-files.ts imports.

/** OCRs the PDFs named (in `rulesDir`), writing each one's text to `outputDir`. */
export type Ocr = (files: string[], dirs: { rulesDir: string; outputDir: string }) => unknown;

/** A rulebook's text, its pages marked, from its PDF's bytes: extracted, or OCR'd when it is a scan. Throws when there is none. */
export function rulesTextOf(bytes: Uint8Array, key: string, ocr?: Ocr): Promise<string>;
