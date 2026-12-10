import type { ReactNode } from 'react';

interface Props {
  label: string;
  /** What the row holds now, to the right of the label; it wraps, never cut short. */
  trailing?: ReactNode;
  /** A picture or mark before the label. */
  leading?: ReactNode;
  onClick: () => void;
}

/**
 * A row of the owner's edit form that opens a sheet (Box art, Keywords): the
 * label, what it holds now to its right, and a chevron. A button that fills the
 * row, so the whole row is the tap target.
 */
export function PickerRow({ label, trailing, leading, onClick }: Props) {
  return (
    <button
      type="button"
      className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg2"
      aria-haspopup="dialog"
      onClick={onClick}
    >
      {leading}
      <span className="flex-none text-[14px] text-text">{label}</span>
      <span className="flex min-w-0 flex-1 flex-wrap justify-end gap-1">{trailing}</span>
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4 flex-none text-text3">
        <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  );
}
