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
  /** The layout lint's approved exception for this button, as its `data-lint-ok` mark. */
  lintOk?: string;
}

/**
 * The switch between a few choices: an inset track, chosen raised. 28px visible, 44px tap; `fill`
 * shares the width.
 */
export default function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
  fill = false,
  radio = false,
  lintOk,
}: {
  items: readonly Item<K>[];
  /** The chosen one; a list is independent toggles, `onChange` getting the flipped key. */
  value: K | readonly K[];
  onChange: (key: K) => void;
  /** Names the group. */
  label: string;
  fill?: boolean;
  /** A choice that is exactly one of several (radio roles) rather than a set of toggles. */
  radio?: boolean;
  /** The layout lint's approved exception, as its `data-lint-ok` mark. */
  lintOk?: string;
}) {
  return (
    <div
      role={radio ? 'radiogroup' : 'group'}
      aria-label={label}
      data-lint-ok={lintOk}
      className={`gap-1 rounded-control border border-border bg-bg2 p-0.5 ${fill ? 'grid' : 'flex w-max'}`}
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
            data-lint-ok={it.lintOk}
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
