import type { ReactNode } from 'react';

/** A row that opens what's under it, with how many are inside: the house rules and a Don't forget topic. */
export default function FoldRow({
  title,
  count,
  open,
  onToggle,
  large = false,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  /** A heading of the card's own, not a topic under one. */
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`flex min-h-11 w-full cursor-pointer items-center gap-2 px-4 text-left font-semibold text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue ${large ? 'text-[16px]' : 'text-[14px]'}`}
      >
        {title}
        <span className="ml-auto text-[14px] font-normal text-text2 tabular-nums">
          {count}
          <span className="sr-only">{count === 1 ? ' rule' : ' rules'}</span>
        </span>
        <svg
          className={`-mr-1 size-5 flex-none text-text2 ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 5.5l5 5 5-5" />
        </svg>
      </button>
      {open && <div className="border-t border-border">{children}</div>}
    </div>
  );
}
