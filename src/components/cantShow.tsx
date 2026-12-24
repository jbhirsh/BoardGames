import { pdfNoteClass } from './sharedClasses';

// Shown for an unshowable rulebook by PdfReader and, when it won't run, the rules page. Separate so
// that page needn't load pdf.js.
export const CANT_SHOW = (
  <p className={pdfNoteClass}>This rulebook couldn’t be shown here. Download the PDF above instead.</p>
);
