import { useState } from 'react';
import { KW, KEYWORD_GROUPS } from '../data/keywords';
import type { KeywordId } from '../data/types';
import PickerSheet from './PickerSheet';
import { PickerRow } from './PickerRow';
import { tapTargetClass } from './sharedClasses';

interface Props {
  /** The keywords the game has. */
  value: ReadonlySet<KeywordId>;
  onToggle: (id: KeywordId) => void;
}

/** The keywords the game has, in the sheet's order. */
const chosenIds = (value: ReadonlySet<KeywordId>) =>
  KEYWORD_GROUPS.flatMap((group) => group.ids).filter((id) => value.has(id));

const CheckMark = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5 flex-none">
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/**
 * The game's keywords on the owner's edit form: one row that shows which it
 * has as pills, opening a sheet of every keyword as a chip to switch on or off, in
 * the groups of KEYWORD_GROUPS, three to a row so the rows line up. A chip is a
 * toggle button (aria-pressed), not a checkbox: switched on it takes the
 * accent and a tick, so colour isn't all that says it.
 */
export default function KeywordsPicker({ value, onToggle }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickerRow
        label="Keywords"
        trailing={chosenIds(value).map((id) => (
          <span key={id} className="rounded-full bg-blue-bg2 px-2.5 py-1 text-[12px] leading-4 text-blue">
            {KW[id]}
          </span>
        ))}
        onClick={() => setOpen(true)}
      />
      {open && (
        <PickerSheet title="Keywords" onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-4">
            {KEYWORD_GROUPS.map((group) => (
              <section key={group.title} aria-label={group.title}>
                <h4 className="mb-1 text-[12px] font-medium text-text2">{group.title}</h4>
                <ul className="grid grid-cols-3 gap-x-2 gap-y-3">
                  {group.ids.map((id) => {
                    const on = value.has(id);
                    return (
                      <li key={id} className="flex">
                        <button
                          type="button"
                          aria-pressed={on}
                          className={`flex h-8 w-full cursor-pointer items-center justify-center gap-1 rounded-full border px-1 text-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass} ${
                            on
                              ? 'border-blue bg-blue-bg2 text-blue'
                              : 'border-border2 bg-bg2 text-text2 can-hover:hover:border-border-hover'
                          }`}
                          onClick={() => onToggle(id)}
                        >
                          {on && <CheckMark />}
                          {KW[id]}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </PickerSheet>
      )}
    </>
  );
}
