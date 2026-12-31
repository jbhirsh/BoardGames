import type { KeyboardEvent, ReactNode } from 'react';
import { radioMove } from '../utils/radioMove';
import { tapTargetClass } from './sharedClasses';
import { must, present } from '../../shared/must.ts';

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
 * shares the width. A `radio` one is one Tab stop: arrows, Home and End move and pick.
 */
export default function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
  fill = false,
  tight = false,
  natural = false,
  tall = false,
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
  /** Less room round each label, so four fit a phone, the track's edges where they were. */
  tight?: boolean;
  /** With `fill`, each as wide as its words, not all equal: for too many to be equal. */
  natural?: boolean;
  /** 34px to see rather than 28px, for a bar of tabs a thumb reaches for (the Rule Helper's dock). */
  tall?: boolean;
  /** A choice that is exactly one of several (radio roles) rather than a set of toggles. */
  radio?: boolean;
  /** The layout lint's approved exception, as its `data-lint-ok` mark. */
  lintOk?: string;
}) {
  // A radio group's arrows go round its choices, passing over the ones that can't be picked.
  const open = items.filter((it) => !it.disabled);
  const tabStop = open.find((it) => it.key === value) ?? open[0];
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, key: K) => {
    const to = radioMove(
      e.key,
      open.findIndex((it) => it.key === key),
      open.length,
    );
    if (to === null) return;
    e.preventDefault();
    const buttons = present(e.currentTarget.parentElement).querySelectorAll('button');
    must(buttons[items.indexOf(must(open[to]))]).focus();
    onChange(must(open[to]).key);
  };
  return (
    <div
      role={radio ? 'radiogroup' : 'group'}
      aria-label={label}
      data-lint-ok={lintOk}
      className={`gap-1 rounded-control border border-border bg-bg2 ${tight ? 'px-px py-0.5' : 'p-0.5'} ${fill ? 'grid' : 'flex w-max'}`}
      style={
        fill ? { gridTemplateColumns: `repeat(${items.length}, ${natural ? 'auto' : 'minmax(0, 1fr)'})` } : undefined
      }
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
            tabIndex={radio ? (it === tabStop ? 0 : -1) : undefined}
            onKeyDown={radio ? (e) => onKeyDown(e, it.key) : undefined}
            onClick={() => onChange(it.key)}
            className={`relative grid ${tall ? 'h-8.5' : 'h-7'} min-w-8 cursor-pointer place-items-center rounded-md ${tight ? 'px-1 whitespace-nowrap' : 'px-2.5'} text-[12px] font-semibold [transition:background_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40 ${tapTargetClass} ${on ? 'active bg-surface text-dark shadow-(--shadow-sm)' : 'text-text3 can-hover:hover:text-text'}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
