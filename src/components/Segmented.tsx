import type { ReactNode } from 'react';
import { tapTargetClass } from './sharedClasses';

interface Item<K extends string> {
  key: K;
  /** What shows: words or an icon. */
  label: ReactNode;
  /** The button's name when `label` is an icon. */
  name?: string;
  disabled?: boolean;
  /** The element focus is handed to (`data-focus-target`). */
  focusTarget?: string;
}

/**
 * The one switch between a few choices (Grid or List, Collection or Wishlist,
 * New players or Experienced, Wishlist, Coming soon or Collection): an inset
 * track with the chosen one raised in it. 28px visible with a 44px tap area;
 * `fill` makes the choices share the track's width.
 */
export default function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
  fill = false,
  radio = false,
}: {
  items: readonly Item<K>[];
  /** The chosen one; a list is a set of toggles that can each be on, each tap flipping its own (`onChange` gets that key). */
  value: K | readonly K[];
  onChange: (key: K) => void;
  /** Names the group. */
  label: string;
  fill?: boolean;
  /** A choice that is exactly one of several (radio roles) rather than a set of toggles. */
  radio?: boolean;
}) {
  return (
    <div
      role={radio ? 'radiogroup' : 'group'}
      aria-label={label}
      className={`gap-0.5 rounded-control border border-border bg-bg2 p-0.5 ${fill ? 'grid' : 'flex w-max'}`}
      style={fill ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((it) => {
        const on = Array.isArray(value) ? value.includes(it.key) : it.key === value;
        return (
          <button
            key={it.key}
            type="button"
            role={radio ? 'radio' : undefined}
            aria-checked={radio ? on : undefined}
            aria-pressed={radio ? undefined : on}
            aria-label={it.name}
            disabled={it.disabled}
            data-focus-target={it.focusTarget}
            onClick={() => onChange(it.key)}
            className={`relative grid h-7 min-w-8 cursor-pointer place-items-center rounded-md px-2.5 text-[12px] font-semibold [transition:background_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40 ${tapTargetClass} ${on ? 'active bg-surface text-dark shadow-(--shadow-sm)' : 'text-text3 can-hover:hover:text-text'}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
