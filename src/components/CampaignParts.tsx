import type { ReactNode } from 'react';
import healthIcon from '../assets/campaign-sheet/health.png';
import manaIcon from '../assets/campaign-sheet/mana.png';
import goldIcon from '../assets/campaign-sheet/gold.png';
import { choiceChipClass } from './sharedClasses';

/** The game's own health, mana and gold symbols, in the order its cards and sheet list them. */
const STAT_ICONS = [
  { name: 'health', src: healthIcon },
  { name: 'mana', src: manaIcon },
  { name: 'gold', src: goldIcon },
] as const;

/** One of the game's stat symbols, named for assistive tech unless a number beside it already says it. */
export function StatIcon({ kind, className = 'size-5' }: { kind: 0 | 1 | 2; className?: string }) {
  const { name, src } = STAT_ICONS[kind];
  return <img src={src} alt={name} className={className} />;
}

/** A choice button of the sheets: pressed when chosen, on one line, a locked one drawn the same and not tappable. */
export function Chip({
  on,
  onClick,
  children,
  label,
  className = '',
  locked = false,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  /** The button's name where its text alone is not enough. */
  label?: string;
  className?: string;
  locked?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${choiceChipClass} whitespace-nowrap ${locked ? 'pointer-events-none' : ''} ${className}`}
      aria-pressed={on}
      aria-label={label}
      aria-disabled={locked || undefined}
      tabIndex={locked ? -1 : undefined}
      onClick={locked ? undefined : onClick}
    >
      {children}
    </button>
  );
}

/** A label with something on its right (a stepper, a number). */
export function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 text-[14px] text-text">
      <span>{label}</span>
      {children}
    </div>
  );
}

/** A row of the sheet's card: a label and its value, opening a sheet; a locked one is dimmed and does nothing. */
export function Row({
  label,
  value,
  onClick,
  locked = false,
}: {
  label: string;
  value: ReactNode;
  onClick: () => void;
  locked?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={locked ? undefined : onClick}
      aria-disabled={locked || undefined}
      className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 border-b border-border text-left last:border-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-disabled:cursor-default"
    >
      <span className={`text-[14px] font-medium ${locked ? 'text-text3' : 'text-text'}`}>{label}</span>
      <span className={`text-[14px] ${locked ? 'text-text3' : 'text-text2'}`}>{value}</span>
    </button>
  );
}

/** A section of a sheet: a small heading with a rule, then its rows. */
export function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1" aria-label={title}>
      <h3 className="border-b border-border pb-1 text-[12px] font-semibold tracking-[0.4px] text-text2 uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}
