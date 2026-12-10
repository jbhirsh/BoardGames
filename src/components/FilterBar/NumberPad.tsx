import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useFilter } from '../../context/useFilter';
import { padDelete, padDigit } from '../../utils/playersPad';

const keyClass =
  'flex size-10 cursor-pointer items-center justify-center rounded-control border text-[16px] font-semibold select-none';
const keyOffClass = 'border-border bg-bg2 text-text';
const keyOnClass = 'border-blue-fill bg-blue-fill text-on-fill';

/** One pad key: a button the pad's mousedown guard keeps from taking focus. */
function Key({
  label,
  name,
  pressed,
  onPress,
}: {
  label: ReactNode;
  name?: string;
  pressed?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={name}
      aria-pressed={pressed}
      className={`${keyClass} ${pressed ? keyOnClass : keyOffClass}`}
      onClick={onPress}
    >
      {label}
    </button>
  );
}

/** The player count's number pad: 1 to 9, Any (clears), 0 and delete, on a 40px key with a 44px pitch. */
export function NumberPad() {
  const { state, dispatch } = useFilter();
  const n = state.players;
  // The field keeps focus (below), and its text is selected again once the count is in, so a digit typed next
  // replaces what a key set, as a key would, rather than appending to it.
  const set = (value: number) => {
    flushSync(() => dispatch({ type: 'SET_PLAYERS', payload: value }));
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.select();
  };
  const ref = useRef<HTMLDivElement>(null);
  // Nothing in the pad, its padding and gaps included, takes focus: the field stays focused and the pad open.
  // The keys are not tab stops either: a keyboard types the count into the field.
  useEffect(() => {
    const pad = ref.current;
    const keep = (e: MouseEvent) => e.preventDefault();
    pad?.addEventListener('mousedown', keep);
    return () => pad?.removeEventListener('mousedown', keep);
  }, []);
  return (
    <div
      ref={ref}
      role="group"
      aria-label="Number of players pad"
      className="absolute top-[calc(100%+8px)] left-1/2 z-300 w-max -translate-x-1/2 rounded-control border border-border2 bg-surface p-2 shadow-(--shadow-md)"
    >
      <span
        aria-hidden="true"
        className="absolute -top-1.5 left-1/2 -ml-1.25 size-2.5 rotate-45 border-t border-l border-border2 bg-surface"
      />
      <div className="grid grid-cols-3 gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <Key key={d} label={d} pressed={n === d} onPress={() => set(padDigit(n, d))} />
        ))}
        <Key label={<span className="text-[14px]">Any</span>} name="Any" pressed={n === 0} onPress={() => set(0)} />
        <Key label={0} onPress={() => set(padDigit(n, 0))} />
        <Key label={'⌫'} name="Delete" onPress={() => set(padDelete(n))} />
      </div>
    </div>
  );
}
