import { pageLabel, pageSpoken } from '../utils/pageLabel';

/**
 * A rulebook page's chip (`p.4`) as a link that opens the reader there, the
 * one the Setup card and the How to play card share: a plain click opens the
 * reader through `onOpen`, a modified one or a failed reader leaves it to the
 * browser (the PDF in a new tab). `tag` names a rulebook when a card draws
 * more than one.
 */
export default function PageChip({
  pdf,
  label,
  page,
  endPage,
  tag,
  top,
  stacked,
  readerFailed,
  onOpen,
}: {
  pdf: string;
  label: string;
  page: number;
  /** The quote's second page, when a page break cuts it: the chip names both and opens the first. */
  endPage?: number;
  tag?: string;
  /** Sit at the top, level with a line's first row of text, rather than centered (a line that wraps). */
  top?: boolean;
  /** One of several chips in a column (a line with several sources): the chip stays centred. */
  stacked?: boolean;
  readerFailed: boolean;
  onOpen: () => void;
}) {
  return (
    <a
      href={`${pdf}#page=${page}`}
      target={readerFailed ? '_blank' : undefined}
      rel={readerFailed ? 'noopener noreferrer' : undefined}
      onClick={(e) => {
        if (readerFailed || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen();
      }}
      className={`flex h-11 min-w-20 shrink-0 justify-end pr-2 ${top && !stacked ? 'items-start pt-1.5' : 'items-center'} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue`}
    >
      <span className="sr-only">
        {readerFailed
          ? `${label}, ${pageSpoken(page, endPage)}:`
          : endPage === undefined
            ? `${label},`
            : `${label}, ${pageSpoken(page, endPage)}`}
      </span>{' '}
      <span
        // The range is said above in words, so its digits and dash are not read out again.
        aria-hidden={!readerFailed && endPage !== undefined ? true : undefined}
        // Wider only where the label needs it: a chip that names its rulebook (`Ext p.9`) is longer than 64px.
        className="grid h-6 min-w-16 place-items-center rounded-control bg-blue-bg px-1 text-[12px] font-semibold whitespace-nowrap text-blue"
      >
        {readerFailed ? 'PDF ↗' : tag ? `${tag} ${pageLabel(page, endPage)}` : pageLabel(page, endPage)}
      </span>
    </a>
  );
}
