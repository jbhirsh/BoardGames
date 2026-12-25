import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  dropIndex,
  moveRow,
  notesOf,
  removeRow,
  insertPick,
  setRowCounts,
  setRowText,
  toggleCount,
  type EditKind,
  type Row,
} from '../utils/cardEdit';
import { Chip, MoreEvidence, noteClass, Quote } from './CardEvidence';
import { sheetQuietClass } from './formClasses';
import { PlusIcon } from './Icons';
import Segmented from './Segmented';
import { SheetIconButton } from './SheetFrame';
import { tapTargetClass } from './sharedClasses';

const WORD: Record<EditKind, string> = { setup: 'Step', scoring: 'Rule', howto: 'Line' };

/** The text box's own type, which the blue layer behind it repeats so the two line up letter for letter. */
const FIELD_TEXT = 'px-3 text-[16px] leading-6 whitespace-pre-wrap break-words';

/** A line's words with everything in braces in blue: what changes with the player picker, and the pick link. */
function Blue({ text }: { text: string }) {
  return text.split(/(\{[^{}]+\})/).map((bit, i) =>
    i % 2 ? (
      <span key={i} className="text-blue">
        {bit}
      </span>
    ) : (
      bit
    ),
  );
}

/** The words of a line, as tall as they are (a text area never scrolls inside the sheet). */
export function Field({
  value,
  label,
  autoFocus,
  plain = false,
  onChange,
  onCursor,
}: {
  value: string;
  label: string;
  autoFocus?: boolean;
  /** Words with nothing in braces to draw blue: the box shows its own text. */
  plain?: boolean;
  onChange: (text: string) => void;
  /** Where the cursor is when the box loses focus (for the Pick link button). */
  onCursor?: (at: number) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    // A plain box takes its height from the copy of its words behind it. So it follows the text's size by itself.
    if (plain) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, plain]);
  useLayoutEffect(() => {
    if (autoFocus) ref.current!.focus();
  }, [autoFocus]);
  return (
    // A textarea over a layer. The layer draws braced words blue under transparent text; `plain` only sizes the box.
    <div className="relative">
      {plain ? (
        <div aria-hidden="true" className={`invisible min-h-11 border border-transparent py-2.25 ${FIELD_TEXT}`}>
          {`${value}\u200b`}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-lg border border-transparent py-2 text-text ${FIELD_TEXT}`}
        >
          <Blue text={value} />
          {value.endsWith('\n') ? '\u200b' : ''}
        </div>
      )}
      <textarea
        ref={ref}
        rows={1}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => onCursor?.(e.currentTarget.selectionStart)}
        className={`${plain ? 'absolute inset-0 h-full' : 'relative block min-h-10'} w-full resize-none overflow-hidden rounded-lg border border-field bg-bg caret-text placeholder:text-text3 focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-bg2)] focus:outline-none ${FIELD_TEXT} ${plain ? 'py-2.25 text-text' : 'py-2 text-transparent'}`}
        style={plain ? undefined : { backgroundColor: 'transparent' }}
      />
    </div>
  );
}

/** Six dots: what a line is picked up by. */
const grip = (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
    {[4, 8, 12].flatMap((y) => [5.5, 10.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.1" />))}
  </svg>
);

/**
 * Editable lines (#517): textarea, drag handle (arrows work), delete, add
 * button. Rulebook lines show their purpose, unchanged here.
 */
export default function LineEditor({
  kind,
  rows,
  counts,
  onChange,
  onAdd,
  fresh,
}: {
  kind: EditKind;
  rows: readonly Row[];
  /** Every player count the card covers: a line can be for some of them. */
  counts: readonly number[];
  onChange: (rows: Row[]) => void;
  onAdd: () => void;
  /** The key of a line just added, whose text area takes focus. */
  fresh: string | null;
}) {
  const word = WORD[kind];
  /** Where the cursor was in the line last typed in, for the Pick link button. */
  const [cursor, setCursor] = useState<{ key: string; at: number } | null>(null);
  /** The line being dragged and the index it would land at. */
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  /** Handlers' drag state: React may render late, so drops can't trust the last render. */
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
      <ul>
        {rows.map((row, i) => {
          const notes = notesOf(kind, row.was);
          const name = `${word} ${i + 1}`;
          // The blue line marks landing: above when before, below when after.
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
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {counts.length > 1 && (
                  <Segmented
                    fill
                    label={`Players for ${name}`}
                    value={(row.counts ?? counts).map(String)}
                    onChange={(n) => onChange(setRowCounts(rows, i, toggleCount(row.counts, counts, Number(n))))}
                    items={counts.map((n) => ({ key: String(n), label: n, name: `${n} players` }))}
                  />
                )}
                <Field
                  value={row.text}
                  label={name}
                  autoFocus={fresh === row.key}
                  onChange={(text) => onChange(setRowText(rows, i, text))}
                  onCursor={(at) => setCursor({ key: row.key, at })}
                />
                {notes.length > 0 && <span className={noteClass}>{notes.join(' · ')}</span>}
                {row.was?.sources[0] ? (
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <span className="min-w-0 flex-1">
                      <Quote quote={row.was.sources[0].quote} line={row.text.replace(/[{}]/g, '')} />
                    </span>
                    <Chip page={row.was.sources[0].page} endPage={row.was.sources[0].endPage} />
                    <MoreEvidence sources={row.was.sources} line={row.text.replace(/[{}]/g, '')} />
                  </div>
                ) : (
                  <span className={noteClass}>No page or quote</span>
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
      <div className="flex gap-2 border-t border-border px-4 py-3">
        <button
          type="button"
          className={`${sheetQuietClass} flex items-center justify-center gap-2 [&>svg]:-ml-0.5`}
          aria-label={`Add ${word.toLowerCase()}`}
          onClick={onAdd}
        >
          <PlusIcon />
          {word}
        </button>
        {kind === 'setup' && rows.length > 0 && (
          <button
            type="button"
            className={`${sheetQuietClass} flex items-center justify-center gap-2 whitespace-nowrap`}
            onClick={() => {
              // At the cursor of the line last typed in, else the end of the last line.
              const found = cursor ? rows.findIndex((r) => r.key === cursor.key) : -1;
              const index = found < 0 ? rows.length - 1 : found;
              const text = rows[index]!.text;
              onChange(setRowText(rows, index, insertPick(text, found < 0 ? text.length : cursor!.at)));
            }}
          >
            Pick link
          </button>
        )}
      </div>
    </>
  );
}
