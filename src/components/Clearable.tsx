import { useRef, type ReactElement, type ReactNode } from 'react';
import { present } from '../../shared/must.ts';

/** The field fills the wrapper, with room for the × on a phone and none of Safari's own beside it. */
const fillClass =
  '*:min-w-0 *:flex-1 max-sm:has-[>button]:[&_input]:pr-10 max-sm:[&_input::-webkit-search-cancel-button]:appearance-none';

/** A phone's little × at a field's right. Holding the press keeps focus in the field, so the keyboard stays up. */
export function ClearButton({ at = 'right-1.5', onClick }: { at?: 'right-1.5' | 'right-9.5'; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Clear text"
      // 24px to hit and a 20px disc to see, with the tap area reaching 44px round it.
      className={`absolute top-1/2 ${at} grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full after:absolute after:inset-[min(0px,calc(50%-22px))] after:content-[''] focus-visible:outline-2 focus-visible:outline-blue sm:hidden`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <span className="grid size-5 place-items-center rounded-full bg-text3 text-surface">
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
          <path d="M1.5 1.5l5 5M6.5 1.5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
    </button>
  );
}

interface FieldProps {
  value?: string | number;
  disabled?: boolean;
  readOnly?: boolean;
  children?: ReactNode;
}

/** What the field holds, as the × sees it: nothing while it can't be typed in. */
function held(child: ReactElement<FieldProps>): string {
  const field = child.type === 'label' ? (child.props.children as ReactElement<FieldProps>) : child;
  const { value = '', disabled, readOnly } = field.props;
  return disabled || readOnly ? '' : String(value);
}

/**
 * A text or search field with a ClearButton while it holds something, which empties it as typing would. `className` is
 * the field's place in its layout, which the wrapper takes over from it.
 */
export default function Clearable({
  value,
  className = '',
  own = false,
  children,
}: {
  /** What the field holds, where its element doesn't say. */
  value?: string;
  className?: string;
  /** True for a field that keeps its own width and padding. */
  own?: boolean;
  /** The field: one input, or a label round one. */
  children: ReactElement<FieldProps>;
}) {
  const wrap = useRef<HTMLSpanElement>(null);
  return (
    <span ref={wrap} className={`relative flex min-w-0 items-center ${own ? '' : fillClass} ${className}`}>
      {children}
      {(value ?? held(children)) !== '' && (
        <ClearButton
          onClick={() => {
            const input = present(wrap.current?.querySelector('input'));
            // Through the prototype's setter, past React's own, so the field's onChange hears it.
            Reflect.set(Object.getPrototypeOf(input) as object, 'value', '', input);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
          }}
        />
      )}
    </span>
  );
}
