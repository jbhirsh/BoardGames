import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { nameInputClass } from './scorePadClasses';
import RecentNames from './RecentNames';
import { useLongNames } from '../hooks/useLongNames';
import { useConfirm } from './ConfirmSheet';
import { focusTarget } from '../client/focus';
import { isTyped, namesToOffer } from '../utils/playerNames';
import type { RememberedNames } from '../hooks/useRememberedNames';
import { present } from '../../shared/must.ts';
import { ClearButton } from './Clearable';

interface Props {
  /** The names as typed (an empty one stands for its seat, "Player 2"). */
  names: readonly string[];
  /** What an empty name stands for: "Player 2", "Team 1". */
  placeholder: (index: number) => string;
  /** What a name's box is called to a screen reader; the placeholder when absent. */
  label?: (index: number) => string;
  onRename: (index: number, name: string) => void;
  /** Takes that player away; absent at the fewest players or on a fixed table. */
  onRemove?: (index: number) => void;
  /** Absent when no one can be added. */
  onAdd?: () => void;
  /** The names this phone remembers (#626), offered under a box when it's tapped; absent where the seats aren't people. */
  remembered?: RememberedNames;
}

/** A name box's room at its right: for its −, and on a phone for the × beside that. */
function padding(removes: boolean, clears: boolean) {
  if (removes) return clears ? 'pr-10 max-sm:pr-18' : 'pr-10';
  return clears ? 'max-sm:pr-10' : '';
}

/** The × of the box being typed in alone, as each box may already have its − beside it. */
function BoxClear({ on, beside, onClear }: { on: boolean; beside: boolean; onClear: () => void }) {
  return on && <ClearButton at={beside ? 'right-9.5' : 'right-1.5'} onClick={onClear} />;
}

/**
 * Name boxes every score pad asks before starting, with − and + for table size. Hidden once started until New game.
 * With remembered names (#626), boxes are comboboxes listing unused matches (RecentNames).
 */
export default function PlayerNames({
  names,
  placeholder,
  label = placeholder,
  onRename,
  onRemove,
  onAdd,
  remembered,
}: Props) {
  const { grid, isLong } = useLongNames(names);
  const listId = useId();
  const [open, setOpen] = useState<number | null>(null);
  const { ask, dialog } = useConfirm();
  const openWrap = useRef<HTMLDivElement | null>(null);
  const offered = (i: number) => (remembered ? namesToOffer(remembered.names, names, i, placeholder) : []);
  const combobox = Boolean(remembered?.names.length);
  const boxId = (i: number) => `${listId}-box${i}`;
  const listOf = (i: number) => `${listId}-list${i}`;

  // A tap outside closes the list: iOS doesn't blur a box for a tap on something that can't take focus.
  // A dialog over it (Clear all's confirm sheet) is its own.
  useEffect(() => {
    if (open === null) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Element;
      if (openWrap.current?.contains(target) || (target as Partial<Element>).closest?.('[role="dialog"]')) return;
      setOpen(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // Closes once focus leaves box and list (relatedTarget may be missing
  // between).
  const close = (e: FocusEvent<HTMLDivElement>, i: number) => {
    const wrap = e.currentTarget;
    if (wrap.contains(e.relatedTarget)) return;
    window.setTimeout(() => {
      // Another box may have opened its own list meanwhile: only this box's closes.
      if (!wrap.contains(document.activeElement)) setOpen((at) => (at === i ? null : at));
    });
  };
  function onBoxKeyDown(e: KeyboardEvent<HTMLInputElement>, i: number) {
    if (open !== i || !offered(i).length) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      // The list closes, not a menu it sits in (Who goes first's players).
      e.stopPropagation();
      setOpen(null);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      // The box's own wrapper holds its list.
      focusTarget(present(e.currentTarget.parentElement), 'recent-name');
    }
  }

  return (
    <div
      ref={grid}
      // Two a row, one if boxes would be under 7ch (large text). A long name takes a row, and the next box fills the gap.
      className="grid grid-flow-row-dense grid-cols-[repeat(auto-fill,minmax(max(7em,40%),1fr))] gap-3"
    >
      {names.map((name, i) => {
        const offer = open === i ? offered(i) : [];
        const shown = remembered !== undefined && offer.length > 0;
        const forget = remembered?.writable ? remembered.forget : undefined;
        return (
          <div
            key={i}
            ref={shown ? openWrap : undefined}
            data-seat
            className={`group/seat relative ${shown ? 'z-20' : ''} ${isLong(i) ? 'col-span-full' : ''}`}
            onBlur={(e) => close(e, i)}
          >
            <input
              id={boxId(i)}
              className={`${nameInputClass} w-full min-w-0 text-left placeholder:text-text3 ${padding(Boolean(onRemove), open === i && name !== '')}`}
              type="text"
              role={combobox ? 'combobox' : undefined}
              aria-autocomplete={combobox ? 'list' : undefined}
              aria-expanded={combobox ? shown : undefined}
              aria-controls={shown ? listOf(i) : undefined}
              aria-label={`${label(i)} name`}
              placeholder={placeholder(i)}
              value={name}
              maxLength={24}
              autoComplete={remembered ? 'off' : undefined}
              onFocus={() => setOpen(i)}
              onClick={() => setOpen(i)}
              onKeyDown={(e) => onBoxKeyDown(e, i)}
              onChange={(e) => {
                onRename(i, e.target.value);
                setOpen(i);
              }}
            />
            <BoxClear
              on={open === i && name !== ''}
              beside={Boolean(onRemove)}
              onClear={() => {
                onRename(i, '');
                present(document.getElementById(boxId(i))).focus();
              }}
            />
            {/* The name's own width, to tell whether half a row holds it. */}
            <span
              data-name-width
              aria-hidden="true"
              className="invisible absolute top-0 left-0 text-[16px] whitespace-pre"
            >
              {name}
            </span>
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove ${label(i)}`}
                onClick={() => onRemove(i)}
                className={`absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-bg2 text-text2 after:absolute after:inset-[min(0px,calc(50%-22px))] after:content-[''] can-hover:hover:bg-bg3 can-hover:hover:text-text`}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 5h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            )}
            {shown && (
              <RecentNames
                id={listOf(i)}
                names={offer}
                onPick={(picked) => {
                  onRename(i, picked);
                  setOpen(null);
                }}
                onForget={forget}
                onClearAll={
                  forget && !isTyped(name, placeholder)
                    ? () =>
                        ask({
                          title: 'Clear all names?',
                          body: 'The names this phone remembers are forgotten.',
                          yes: 'Clear all',
                          danger: true,
                          run: remembered.forgetAll,
                        })
                    : undefined
                }
                onLeave={(closing) => {
                  // Focusing the box opens its list again, so a close comes after it.
                  present(document.getElementById(boxId(i))).focus();
                  if (closing) setOpen(null);
                }}
              />
            )}
          </div>
        );
      })}
      {onAdd && (
        <button
          type="button"
          aria-label="Add player"
          onClick={onAdd}
          className={`${nameInputClass} flex w-full cursor-pointer items-center justify-center border-dashed text-[16px] text-text2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue focus-visible:outline-solid can-hover:hover:border-blue can-hover:hover:text-blue`}
        >
          +
        </button>
      )}
      {dialog}
    </div>
  );
}
