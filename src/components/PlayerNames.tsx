import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { nameInputClass } from './scorePadClasses';
import RecentNames from './RecentNames';
import { useConfirm } from './ConfirmSheet';
import { focusTarget } from '../client/focus';
import { isTyped, namesToOffer } from '../utils/playerNames';
import type { RememberedNames } from '../hooks/useRememberedNames';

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
  /** One box to a row, the sheet's whole width (the play log's Players sheet), not two. */
  stacked?: boolean;
}

/**
 * Who's playing, the way every score pad asks before it starts: a name box
 * for each, two to a row where two fit (one, `stacked`, in the play log's sheet), a small − on each while the table can
 * shrink and a dashed + after it while it can grow. The team pads, the card
 * games and the player-at-a-time pads all draw this, so asking for names
 * looks the same on each. Once the game starts the pad hides it: the names
 * are locked in until New game.
 *
 * Given the names this phone remembers, tapping a box opens them in a list
 * under it (RecentNames, #626): the names not already in another seat, and,
 * once a name is typed there, those that start with it. Tapping one puts it
 * in that box. With names to offer each box is a combobox; the list closes
 * on a pick, Escape, a tap or the focus anywhere else.
 */
export default function PlayerNames({
  names,
  placeholder,
  label = placeholder,
  onRename,
  onRemove,
  onAdd,
  remembered,
  stacked = false,
}: Props) {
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
      if (openWrap.current?.contains(target) || target.closest?.('[role="dialog"]')) return;
      setOpen(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // The list closes once the focus has left the box and its list (it may be
  // moving between them, where a browser can report no relatedTarget).
  const close = (e: FocusEvent<HTMLDivElement>, i: number) => {
    const wrap = e.currentTarget;
    if (wrap.contains(e.relatedTarget as Node | null)) return;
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
      focusTarget(e.currentTarget.parentElement!, 'recent-name');
    }
  }

  return (
    <div
      // two to a row, or one where a name box would be under 7 letter-heights wide, as at a large text size
      className={`grid gap-3 ${stacked ? 'grid-cols-1' : 'grid-cols-[repeat(auto-fill,minmax(max(7em,40%),1fr))]'}`}
    >
      {names.map((name, i) => {
        const offer = open === i ? offered(i) : [];
        const shown = remembered !== undefined && offer.length > 0;
        const forget = remembered?.writable ? remembered.forget : undefined;
        return (
          <div
            key={i}
            ref={shown ? openWrap : undefined}
            className={`group/seat relative ${shown ? 'z-20' : ''}`}
            onBlur={(e) => close(e, i)}
          >
            <input
              id={boxId(i)}
              className={`${nameInputClass} w-full min-w-0 text-left placeholder:text-text3 ${onRemove ? 'pr-10' : ''}`}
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
                  document.getElementById(boxId(i))!.focus();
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
          className={`${nameInputClass} flex w-full cursor-pointer items-center justify-center border-dashed text-[16px] text-text2 can-hover:hover:border-blue can-hover:hover:text-blue`}
        >
          +
        </button>
      )}
      {dialog}
    </div>
  );
}
