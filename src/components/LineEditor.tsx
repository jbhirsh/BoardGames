import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { dropIndex, moveRow, notesOf, removeRow, setRowText, type EditKind, type Row } from '../utils/cardEdit';
import { sheetQuietClass } from './formClasses';
import { PlusIcon } from './Icons';
import { SheetIconButton } from './SheetFrame';
import { tapTargetClass } from './sharedClasses';

const WORD: Record<EditKind, string> = { setup: 'Step', scoring: 'Rule', howto: 'Line' };
const HINT: Record<EditKind, string> = {
  setup: 'Wrap a number the player count changes in braces: {5}.',
  scoring: 'Wrap a number the player count changes in stars: **5**.',
  howto: 'A new line joins the section above it. Wrap a number the player count changes in stars: **5**.',
};

/** The words of a line, as tall as they are (a text area never scrolls inside the sheet). */
function Field({
  value,
  label,
  autoFocus,
  onChange,
}: {
  value: string;
  label: string;
  autoFocus: boolean;
  onChange: (text: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  useLayoutEffect(() => {
    if (autoFocus) ref.current!.focus();
  }, [autoFocus]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="block min-h-10 w-full resize-none overflow-hidden rounded-lg border border-border2 bg-bg px-3 py-2 text-[16px] leading-6 text-text placeholder:text-text3 focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-bg2)] focus:outline-none"
    />
  );
}

/** Six dots: what a line is picked up by. */
const grip = (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
    {[4, 8, 12].flatMap((y) => [5.5, 10.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.1" />))}
  </svg>
);

/**
 * A part's lines to edit (#517): each a text area with a handle to drag it
 * (or ArrowUp and ArrowDown on the handle) and a delete button, and a full-width
 * button under them to add one. A line from the rulebook says what it is for
 * (a count, a level) under its text; none of it changes here.
 */
export default function LineEditor({
  kind,
  rows,
  onChange,
  onAdd,
  fresh,
}: {
  kind: EditKind;
  rows: readonly Row[];
  onChange: (rows: Row[]) => void;
  onAdd: () => void;
  /** The key of a line just added, whose text area takes focus. */
  fresh: string | null;
}) {
  const word = WORD[kind];
  /** The line being dragged and the index it would land at. */
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  /**
   * The same drag, read by the handlers: a pointer move's render can land after the next event
   * (React renders a move at its own pace), so a drop must not trust what the last render saw.
   */
  const dragging = useRef<{ from: number; to: number } | null>(null);
  const track = (next: { from: number; to: number } | null) => {
    dragging.current = next;
    setDrag(next);
  };
  /** The handle of a line moved by keyboard, which takes focus back once the line has moved. */
  const [keep, setKeep] = useState<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    keep?.focus();
  }, [keep, rows]);

  const move = (e: PointerEvent<HTMLButtonElement>, from: number) => {
    const centers = Array.from(e.currentTarget.closest('ul')!.children, (li) => {
      const box = li.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    const to = dropIndex(centers, from, e.clientY);
    track({ from, to });
    // Near the sheet's top or bottom edge the list scrolls under the pointer.
    const scroller = e.currentTarget.closest('[data-sheet-scroll]');
    if (scroller) {
      const box = scroller.getBoundingClientRect();
      if (e.clientY < box.top + 40) scroller.scrollBy(0, -12);
      else if (e.clientY > box.bottom - 40) scroller.scrollBy(0, 12);
    }
  };
  const drop = ({ from, to }: { from: number; to: number }) => {
    if (to !== from) onChange(moveRow(rows, from, to));
    track(null);
  };
  const press = (e: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const to = e.key === 'ArrowUp' ? at - 1 : e.key === 'ArrowDown' ? at + 1 : at;
    if (to === at || to < 0 || to >= rows.length) return;
    e.preventDefault();
    setKeep(e.currentTarget);
    onChange(moveRow(rows, at, to));
  };

  return (
    <>
      <p className="px-4 py-3 text-[12px] leading-4 text-text2">{HINT[kind]}</p>
      <ul>
        {rows.map((row, i) => {
          const notes = notesOf(kind, row.was);
          const name = `${word} ${i + 1}`;
          // The blue line shows where the dragged one will land: above the row it lands before, below the one it lands after.
          const mark =
            drag && drag.to === i && drag.from !== i
              ? drag.to < drag.from
                ? 'shadow-[inset_0_2px_0_var(--color-blue)]'
                : 'shadow-[inset_0_-2px_0_var(--color-blue)]'
              : '';
          return (
            <li
              key={row.key}
              className={`flex items-center gap-3 border-t border-border px-4 py-3 ${drag?.from === i ? 'bg-bg2 opacity-70' : ''} ${mark}`}
            >
              <button
                type="button"
                aria-label={`Move ${name}`}
                aria-roledescription="drag handle"
                title="Drag, or use the arrow keys"
                onKeyDown={(e) => press(e, i)}
                onBlur={() => setKeep(null)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  track({ from: i, to: i });
                }}
                onPointerMove={(e) => dragging.current?.from === i && move(e, i)}
                onPointerUp={() => dragging.current?.from === i && drop(dragging.current)}
                onPointerCancel={() => track(null)}
                className={`flex size-6 flex-none cursor-grab touch-none items-center justify-center rounded-md text-text3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue active:cursor-grabbing ${tapTargetClass}`}
              >
                {grip}
              </button>
              <div className="min-w-0 flex-1">
                <Field
                  value={row.text}
                  label={name}
                  autoFocus={fresh === row.key}
                  onChange={(text) => onChange(setRowText(rows, i, text))}
                />
                {notes.length > 0 && (
                  <span className="mt-1 block text-[12px] leading-4 text-text2">{notes.join(' · ')}</span>
                )}
              </div>
              <SheetIconButton label={`Delete ${name}`} onClick={() => onChange(removeRow(rows, i))}>
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </SheetIconButton>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border px-4 py-3">
        <button
          type="button"
          className={`${sheetQuietClass} flex items-center justify-center gap-1.5`}
          aria-label={`Add ${word.toLowerCase()}`}
          onClick={onAdd}
        >
          <PlusIcon />
          {word}
        </button>
      </div>
    </>
  );
}
