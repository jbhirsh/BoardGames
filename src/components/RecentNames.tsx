import { useId, type KeyboardEvent } from 'react';
import {
  recentClearClass,
  recentFootClass,
  recentForgetClass,
  recentForgetDotClass,
  recentListClass,
  recentNameClass,
  recentRowClass,
} from './scorePadClasses';
import { must, present } from '../../shared/must.ts';

interface Props {
  /** The list's id, which its name box names in aria-controls. */
  id: string;
  /** The names to offer, newest first. */
  names: readonly string[];
  onPick: (name: string) => void;
  /** Absent where nothing can be forgotten (a pad's preview): no × then. */
  onForget?: (name: string) => void;
  /** Absent while a box is narrowing the list by what's typed, or where nothing can be forgotten. */
  onClearAll?: () => void;
  /** Focus goes back to the box: closing the list on Escape, keeping it open on an arrow past the top. */
  onLeave: (closing: boolean) => void;
}

// A row press keeps focus in the name box. On phones, tapping a button doesn't focus it, so blur
// would close the list before the click.
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

/** The list's names and Clear all, in order: what the arrow keys move between. */
const stopsOf = (el: Element) => [
  ...present(el.closest('[role="group"]')).querySelectorAll<HTMLButtonElement>('[data-focus-target="recent-name"]'),
];

/**
 * This phone's remembered names (#626) under the tapped box. Names are row text, never aria-labels,
 * so Sentry breadcrumbs miss them. × reads "Forget Priya" by aria-labelledby. No Tab stops: arrows
 * move, Enter picks, Delete forgets, Escape returns.
 */
export default function RecentNames({ id, names, onPick, onForget, onClearAll, onLeave }: Props) {
  const base = useId();
  const forgetWord = `${base}-forget`;
  const nameId = (i: number) => `${base}-n${i}`;

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, name?: string) {
    const stops = stopsOf(e.currentTarget);
    const at = stops.indexOf(e.currentTarget);
    if (e.key === 'Escape') {
      e.preventDefault();
      // The list closes, not a menu it sits in.
      e.stopPropagation();
      onLeave(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      must(stops[Math.min(at + 1, stops.length - 1)]).focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (at === 0) onLeave(false);
      else must(stops[at - 1]).focus();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && name !== undefined && onForget) {
      e.preventDefault();
      // Focus moves to the next name (the one before it, at the end), as this row is about to go.
      const rest = stops.filter((s) => s.dataset.recentName !== undefined && s !== e.currentTarget);
      const to = rest[Math.min(at, rest.length - 1)];
      onForget(name);
      if (to) to.focus();
      else onLeave(false);
    }
  }

  return (
    <div id={id} role="group" aria-label="Recent players" className={recentListClass}>
      <span id={forgetWord} hidden>
        Forget
      </span>
      {names.map((name, i) => (
        <div key={name} className={recentRowClass}>
          <button
            type="button"
            id={nameId(i)}
            tabIndex={-1}
            data-focus-target="recent-name"
            data-recent-name=""
            className={recentNameClass}
            onMouseDown={keepFocus}
            onKeyDown={(e) => onKeyDown(e, name)}
            onClick={() => onPick(name)}
          >
            {name}
          </button>
          {onForget && (
            <button
              type="button"
              tabIndex={-1}
              aria-labelledby={`${forgetWord} ${nameId(i)}`}
              className={recentForgetClass}
              onMouseDown={keepFocus}
              onClick={() => onForget(name)}
            >
              <span className={recentForgetDotClass}>
                <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </span>
            </button>
          )}
        </div>
      ))}
      {onClearAll && (
        <div className={recentFootClass}>
          <button
            type="button"
            tabIndex={-1}
            data-focus-target="recent-name"
            className={recentClearClass}
            onMouseDown={keepFocus}
            onKeyDown={(e) => onKeyDown(e)}
            onClick={onClearAll}
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}
