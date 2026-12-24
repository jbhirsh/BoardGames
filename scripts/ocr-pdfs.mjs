// OCRs image-only rulebooks to <key>.txt. extract-rules-text.mjs runs it in a
// child, isolating pdf.js copies.
//
//   node scripts/ocr-pdfs.mjs <pdf folder> <text folder> azul.pdf suspicion.pdf
//
// Failed files are reported and skipped.
import { writeFile, mkdir } from 'node:fs/promises';
import { join, basename, resolve } from 'node:path';
import { createWorker } from 'tesseract.js';
import { pdf } from 'pdf-to-img';

/**
 * OCRs one PDF in `rulesDir` to its .txt in `outputDir`, each page headed
 * "[Page N]" as extract-rules-text.mjs writes them. An error is logged, not
 * thrown, so one bad file doesn't stop the rest.
 */
export async function ocrFile(file, worker, { rulesDir, outputDir }) {
  const pdfPath = join(rulesDir, file);
  const outName = basename(file, '.pdf') + '.txt';

  try {
    const doc = await pdf(pdfPath, { scale: 2 });
    const pages = [];
    let pageNum = 0;

    for await (const pageImage of doc) {
      pageNum++;
      console.log(`${file} OCR page ${pageNum}/${doc.length}...`);
      const { data } = await worker.recognize(pageImage);
      pages.push(data.text);
    }

    const finalText = pages.map((t, i) => `[Page ${i + 1}]\n${t}`).join('\n\n');
    await writeFile(join(outputDir, outName), finalText);
    console.log(`${file} -> ${outName} (${Buffer.byteLength(finalText)} bytes)`);
  } catch (err) {
    console.error(`${file} -> OCR error: ${err.message}`);
  }
}

/** OCRs `files` (names in `rulesDir`) with one tesseract worker. */
export async function run(files, dirs) {
  await mkdir(dirs.outputDir, { recursive: true });
  if (files.length === 0) {
    console.log('No files to OCR.');
    return;
  }

  const worker = await createWorker('eng');
  for (const file of files) await ocrFile(file, worker, dirs);
  await worker.terminate();
}

if (import.meta.main) {
  const [rulesDir, outputDir, ...files] = process.argv.slice(2);
  if (!rulesDir || !outputDir)
    throw new Error('usage: node scripts/ocr-pdfs.mjs <pdf folder> <text folder> [file.pdf ...]');
  await run(files, { rulesDir: resolve(rulesDir), outputDir: resolve(outputDir) });
}
