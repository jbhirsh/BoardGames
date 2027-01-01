import { useRef, type ReactNode } from 'react';
import { present } from '../../shared/must.ts';

/** The field fills the wrapper, with room for the × on a phone and none of Safari's own beside it. */
const fillClass =
  '*:min-w-0 *:flex-1 max-sm:has-[>button]:[&_input]:pr-10 max-sm:[&_input::-webkit-search-cancel-button]:appearance-none';

/** A phone's little × at a field's right. Holding the press keeps focus in the field, so the keyboard stays up. */
export function ClearButton({ at = 'right-2', onClick }: { at?: 'right-2' | 'right-10'; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Clear text"
      className={`absolute top-1/2 ${at} grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-text3 text-surface after:absolute after:inset-[min(0px,calc(50%-22px))] after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue sm:hidden`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
        <path d="M1.5 1.5l5 5M6.5 1.5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/**
 * A text or search field with a ClearButton while it holds something, which empties it. `className` is the field's
 * place in its layout, which the wrapper takes over from it.
 */
export default function Clearable({
  value,
  onClear,
  className = '',
  own = false,
  children,
}: {
  value: string;
  onClear: () => void;
  className?: string;
  /** True for a field that keeps its own width and padding. */
  own?: boolean;
  /** The field: one input, or a label round one. */
  children: ReactNode;
}) {
  const wrap = useRef<HTMLSpanElement>(null);
  return (
    <span ref={wrap} className={`relative flex min-w-0 items-center ${own ? '' : fillClass} ${className}`}>
      {children}
      {value !== '' && (
        <ClearButton
          onClick={() => {
            onClear();
            present(wrap.current?.querySelector('input')).focus();
          }}
        />
      )}
    </span>
  );
}
