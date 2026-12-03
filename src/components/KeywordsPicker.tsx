import { useState } from 'react';
import { KW, KEYWORD_GROUPS } from '../data/keywords';
import type { KeywordId } from '../data/types';
import PickerSheet from './PickerSheet';
import { PickerRow } from './PickerRow';
import { KeywordIcon } from './KeywordIcon';

interface Props {
  /** The keywords the game has. */
  value: ReadonlySet<KeywordId>;
  onToggle: (id: KeywordId) => void;
}

/** The keywords the game has, in the sheet's order. */
const chosenIds = (value: ReadonlySet<KeywordId>) =>
  KEYWORD_GROUPS.flatMap((group) => group.keywords).filter((id) => value.has(id));

/**
 * The game's keywords on the owner's edit form: one row that shows which it
 * has as pills, opening a sheet of every keyword as an icon tile to switch on or off, in
 * the groups of KEYWORD_GROUPS, three to a row, drawn as the filter's own tiles
 * are. A tile is a toggle button (aria-pressed), not a checkbox.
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
                <ul className="grid grid-cols-3 gap-1.5">
                  {group.keywords.map((id) => {
                    const on = value.has(id);
                    return (
                      <li key={id} className="flex">
                        <button
                          type="button"
                          aria-pressed={on}
                          className={`flex min-h-11 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[12px] [transition:background_0.12s,color_0.12s,border-color_0.12s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${
                            on
                              ? 'border-blue-tint/35 bg-blue-bg font-medium text-blue'
                              : 'border-border bg-bg2 text-text2 can-hover:hover:text-text'
                          }`}
                          onClick={() => onToggle(id)}
                        >
                          <KeywordIcon keyword={id} />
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
