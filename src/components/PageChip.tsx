import { tapTargetClass } from './sharedClasses';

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
  tag,
  top,
  stacked,
  readerFailed,
  onOpen,
}: {
  pdf: string;
  label: string;
  page: number;
  tag?: string;
  /** Sit at the top, level with a line's first row of text, rather than centered (a line that wraps). */
  top?: boolean;
  /** One of several chips in a column (a line with several sources): the link is 32px tall, so the pills sit 8px apart. */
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
      className={`flex ${stacked ? 'h-8' : 'h-11'} w-20 shrink-0 justify-end pr-2 ${top && !stacked ? 'items-start pt-1.5' : 'items-center'} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue ${stacked ? tapTargetClass : ''}`}
    >
      <span className="sr-only">{readerFailed ? `${label}, page ${page}:` : `${label},`}</span>{' '}
      <span className="grid h-6 w-16 place-items-center rounded-control bg-blue-bg text-[12px] font-semibold text-blue">
        {readerFailed ? 'PDF ↗' : tag ? `${tag} p.${page}` : `p.${page}`}
      </span>
    </a>
  );
}
