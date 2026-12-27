import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { useRulebookFile } from '../hooks/useRulebookFile';
import type { Rulebook } from '../utils/rulebooks';
import { formatSize } from '../utils/fileSize';
import { waitsForSave } from '../pdfjs/saved';
import { CANT_SHOW } from './cantShow';
import Notice from './Notice';
import SaveOffline from './SaveOffline';
import { DownloadIcon, OpenIcon } from './RulebookIcons';
import { fewerWordsClass, pdfNoteClass, tapTargetClass, toolButtonClass } from './sharedClasses';

// The page draws the rulebook itself, searchable: phones can't show embedded PDFs (Android Chrome
// nothing, iOS Safari page one). Desktop viewers can't reliably jump or mark cited pages. pdf.js is
// large, so it loads with this page.
// Asked for with the page's own code, not after the games answer, as every book here needs it.
const loadReader = () => import('./PdfReader');
const PdfReader = lazy(loadReader);
// A failure is the reader's to report, when it asks again.
loadReader().catch(() => {});

// Shown for an unshowable rulebook (CANT_SHOW; links above still work), or an unsaved one offline
// (links gone). Opening with signal saves it, except large ones or data saver, which need Save for
// offline.
const notSaved = (bytes: number | null) => (
  <div className={`pb-6 ${fewerWordsClass}`}>
    <Notice tone="info">
      {waitsForSave(bytes) ? (
        // Named as its button reads: "Save offline" on a phone.
        <>
          Not saved on this device yet. Tap Save <span className="rules-wide">for </span>offline next time you have
          signal.
        </>
      ) : (
        'Not saved on this device yet. Open it once with signal.'
      )}
    </Notice>
  </div>
);

/**
 * A note if the reader fails to load or throws (gone after deploy, unsupported browser). The chat
 * and PDF link keep working.
 */
class ReaderBoundary extends Component<
  { children: ReactNode; pdf: string; note: ReactNode; onFail: (pdf: string) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail(this.props.pdf);
  }
  render() {
    return this.state.failed ? this.props.note : this.props.children;
  }
}

/** The open rulebook: its file controls, the reader, and what shows when it can't. */
export default function RulebookReader({
  book,
  file: { failure, attempt, offline, readerFails },
  place,
  citedAt,
  jumpKey,
  quote,
  endPage,
  warm,
}: {
  book: Rulebook;
  file: ReturnType<typeof useRulebookFile>;
  /** The book's tab label, where the game has several. */
  place: string | undefined;
  citedAt: number | null;
  jumpKey: string;
  quote: unknown;
  endPage: unknown;
  warm: readonly { src: string; page: number }[];
}) {
  const size = book.bytes ?? null;
  // This tab's failed rulebook: silent until the reason is known, so notes don't swap.
  const unreachable = failure?.unreachable === true;
  let failNote: ReactNode = CANT_SHOW;
  if (failure && failure.unreachable === undefined) failNote = null;
  else if (unreachable) failNote = notSaved(size);

  // File controls: in the reader's toolbar once up, else their own row while loading or failed.
  const fileLinks = unreachable ? undefined : (
    <span className={`flex items-center gap-3 ${fewerWordsClass}`}>
      {offline.state !== null && (
        <SaveOffline
          pdf={book.pdf}
          state={offline.state}
          hidden={offline.hidden}
          sized={size !== null}
          onSave={offline.save}
        />
      )}
      <a href={book.pdf} download className={`${toolButtonClass} ${tapTargetClass}`}>
        <DownloadIcon />
        <span className="sr-only">
          Download PDF
          {size !== null && (
            <>
              {' '}
              <span id="rules-download-size">{formatSize(size)}</span>
            </>
          )}
        </span>
      </a>
      <a href={book.pdf} target="_blank" rel="noopener noreferrer" className={`${toolButtonClass} ${tapTargetClass}`}>
        <OpenIcon />
        <span className="sr-only">Open PDF</span>
      </a>
    </span>
  );
  const linksRow = fileLinks && <div className="mb-2 flex justify-end gap-1">{fileLinks}</div>;

  return (
    <>
      {/* Toolbar file controls: download (with size, so no surprise big downloads), open, Save
          for offline or its state. Omitted for an unreachable rulebook, where all would be dead. */}
      {!unreachable && (
        // Reader pages draw only near the screen, so printing would give empty boxes; this prints
        // instead.
        <p className="hidden text-[14px] text-text2 print:block">
          To print this rulebook, use Open PDF and print it from the browser’s PDF viewer.
        </p>
      )}
      <ReaderBoundary
        key={`${book.pdf}#${attempt}`}
        pdf={book.pdf}
        note={
          <>
            {linksRow}
            {failNote}
          </>
        }
        onFail={readerFails}
      >
        <Suspense
          // Named like the reader, so the region exists from the start. The coverage crawl reads
          // regions before the reader's code loads.
          fallback={
            <section aria-label={`${book.name} rules`}>
              {linksRow}
              <p className={pdfNoteClass}>Loading the rulebook…</p>
            </section>
          }
        >
          <PdfReader
            src={book.pdf}
            title={`${book.name} rules`}
            actions={fileLinks}
            jump={
              citedAt === null
                ? undefined
                : {
                    page: citedAt,
                    key: jumpKey,
                    place,
                    quote: typeof quote === 'string' && quote !== '' ? quote : undefined,
                    // Only the page after the jump's: a quote that a page break cuts.
                    endPage: endPage === citedAt + 1 ? citedAt + 1 : undefined,
                  }
            }
            warm={warm}
            onFail={readerFails}
            failNote={failNote}
          />
        </Suspense>
      </ReaderBoundary>
    </>
  );
}
