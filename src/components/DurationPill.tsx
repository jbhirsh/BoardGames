import type { ReactNode } from 'react';
import { DUR_LABELS, DUR_PILL_LABELS } from '../data/keywords';
import type { DurationCategory, TimeBudget } from '../data/types';
import { must } from '../../shared/must.ts';

interface Props {
  cat: DurationCategory;
  className?: string;
  /** Text to show instead of the bucket name, such as the game's own "60 min". */
  label?: string;
  /** The time budget a click filters to, which the pill's name says. */
  budget?: TimeBudget;
  onClick?: () => void;
  /** An icon before the text, as a card's time line has. */
  icon?: ReactNode;
}

export default function DurationPill({ cat, className, label, budget, onClick, icon }: Props) {
  // Every bucket looks alike; the dur-* hook names it. A caller's className gives its shape.
  const cls = `${className ?? 'shrink-0 rounded-[20px] px-2.25 py-0.75 text-[12px] font-medium tracking-[0.4px]'} dur-${cat} border border-border bg-bg2 text-text2`;
  const interactive = typeof onClick === 'function';
  return (
    <span
      className={cls}
      onClick={
        interactive
          ? (e) => {
              e.stopPropagation();
              must(onClick)();
            }
          : undefined
      }
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      // The pill filters to the budget its game fits; with the game's own
      // time on it, say so.
      aria-label={
        interactive && label && budget ? `${label}: show games ${DUR_LABELS[budget].toLowerCase()}` : undefined
      }
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                must(onClick)();
              }
            }
          : undefined
      }
    >
      {icon}
      {label ?? DUR_PILL_LABELS[cat]}
    </span>
  );
}
