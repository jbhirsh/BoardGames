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

// A press on a row keeps the focus in the name box: on a phone a tap on a
// button doesn't focus it, so the box's blur would close the list before the
// tap's click landed.
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

/** The list's names and Clear all, in order: what the arrow keys move between. */
const stopsOf = (el: Element) => [
  ...el.closest('[role="group"]')!.querySelectorAll<HTMLButtonElement>('[data-focus-target="recent-name"]'),
];

/**
 * The names this phone remembers (#626), under the name box that was tapped:
 * a row for each, its name to pick and a × to forget it, and Clear all at
 * the foot. Each name is the row's own text, never an aria-label, so a name
 * can't reach Sentry's breadcrumbs (src/instrument.ts scrubs those too); the
 * × reads "Forget Priya" by aria-labelledby. None of it is a Tab stop, so Tab
 * goes on to the next seat: the arrow keys move from the box into the list
 * and between its names, Enter picks, Delete forgets, and Escape goes back.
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
      stops[Math.min(at + 1, stops.length - 1)].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (at === 0) onLeave(false);
      else stops[at - 1].focus();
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
