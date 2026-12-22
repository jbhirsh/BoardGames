import { useFilter } from '../../context/useFilter';
import { DUR_LABELS, KEYWORD_GROUPS, KW, SORT_OPTIONS, TIME_BUDGETS } from '../../data/keywords';
import { sortAllowed } from '../../utils/filterState';
import { MAX_PLAYERS } from '../../utils/playersPad';
import { parseSearch } from '../../utils/searchQuery';
import { KeywordIcon, TimeOptionIcon } from '../KeywordIcon';
import { tapTargetClass } from '../sharedClasses';
import KeywordTip from '../KeywordTip';
import RadioOptions from './RadioOptions';
import type { DurationFilter, KeywordId } from '../../data/types';
import type { ReactNode } from 'react';
import { useEffect, useId, useState } from 'react';

// The filter bar's choices, drawn once for both homes: the dropdowns on a
// wide screen, which close on a pick, and the phone's filter sheet, which
// stays open until Done.

interface PickProps {
  /** Called after a pick, e.g. to close the dropdown it came from. */
  onPicked?: () => void;
}

// A time budget: each keeps every game that fits in it, quick ones included.
const DURATION_OPTIONS: { value: DurationFilter; label: string; icon: ReactNode }[] = [
  { value: 'all', label: 'Any', icon: <TimeOptionIcon value="all" /> },
  ...TIME_BUDGETS.map((b) => ({ value: b, label: DUR_LABELS[b], icon: <TimeOptionIcon value={b} /> })),
];

export function DurationOptions({ onPicked }: PickProps) {
  const { state, dispatch } = useFilter();
  return (
    <RadioOptions
      label="Time available"
      options={DURATION_OPTIONS}
      selected={state.duration}
      menu
      onSelect={(value) => {
        dispatch({ type: 'SET_DURATION', payload: value });
        onPicked?.();
      }}
    />
  );
}

export function SortOptions({ onPicked }: PickProps) {
  const { state, dispatch } = useFilter();
  const options = SORT_OPTIONS.filter((o) => sortAllowed(o.value, state.collection));
  return (
    <RadioOptions
      label="Sort"
      options={options}
      selected={state.baseSort}
      menu
      onSelect={(value) => {
        dispatch({ type: 'SET_SORT', payload: value });
        onPicked?.();
      }}
    />
  );
}

/** The player count's input: a blue "Any" until a number is typed over it, or picked on the pad that opens from it. */
export function PlayersInput({ className, id, onOpen }: { className: string; id?: string; onOpen?: () => void }) {
  // With a pad of our own beside it (the desktop's), the system keypad stays away; the phone's sheet leaves it to iOS.
  const { state, dispatch } = useFilter();
  // A player count typed in the search stands in for the pill's while it is there.
  const named = parseSearch(state.search).players;
  const n = named || state.players;
  return (
    <input
      id={id}
      readOnly={named > 0}
      type="text"
      inputMode={onOpen ? 'none' : 'numeric'}
      pattern={onOpen ? undefined : '[0-9]*'}
      aria-label="Number of players"
      placeholder="Any"
      className={className}
      value={n === 0 ? '' : String(n)}
      onFocus={(e) => {
        e.currentTarget.select();
        if (named === 0) onOpen?.();
      }}
      onClick={named === 0 ? onOpen : undefined}
      onChange={(e) => {
        if (named > 0) return;
        const digits = e.target.value.replace(/\D/g, '');
        dispatch({ type: 'SET_PLAYERS', payload: Math.min(MAX_PLAYERS, Number(digits)) });
      }}
    />
  );
}

/** The phone sheet's player count: one rounded box, typed on iOS's own number keypad. 16px as iOS zooms into smaller text; the grey Any stays small. */
export function PlayersBox() {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={`inline-flex items-center rounded-full border border-field bg-bg2 px-0.5 focus-within:border-blue focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue ${tapTargetClass}`}
    >
      <PlayersInput
        id={id}
        className="h-7 w-20 bg-transparent p-0 text-center text-[16px] font-semibold text-blue outline-none placeholder:text-[14px] placeholder:font-semibold placeholder:text-blue"
      />
    </label>
  );
}

/**
 * One tile: the keyword's icon above its name. A tip says what the keyword
 * means: hover shows it with a mouse, a tap shows it (as well as choosing the
 * keyword) until a tap elsewhere.
 */
function KeywordTile({ id }: { id: KeywordId }) {
  const { state, dispatch } = useFilter();
  const sel = state.keywords.has(id);
  const tipId = useId();
  const [tile, setTile] = useState<HTMLButtonElement | null>(null);
  const [tip, setTip] = useState(false);
  useEffect(() => {
    if (!tip) return;
    const away = (e: PointerEvent) => {
      if (!tile!.contains(e.target as Node)) setTip(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [tip, tile]);
  return (
    <>
      <button
        ref={setTile}
        type="button"
        className={`flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[12px] [transition:background_0.12s,color_0.12s,border-color_0.12s] ${sel ? 'border-blue-tint/35 bg-blue-bg font-medium text-blue' : 'border-border bg-bg2 text-text2 hover:text-text'}`}
        aria-pressed={sel}
        aria-describedby={tip ? tipId : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setTip(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setTip(false)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setTip(true)}
        onBlur={() => setTip(false)}
        onKeyDown={(e) => {
          if (tip && e.key === 'Escape') {
            e.stopPropagation();
            setTip(false);
          }
        }}
        onClick={() => {
          dispatch({ type: 'TOGGLE_KEYWORD', payload: id });
          setTip(true);
        }}
      >
        <KeywordIcon keyword={id} />
        {KW[id]}
      </button>
      {tip && tile && <KeywordTip id={id} anchor={tile} tipId={tipId} />}
    </>
  );
}

/** "Match all filters": off keeps a game with any chosen keyword, on wants every one. */
export function MatchAllSwitch() {
  const { state, dispatch } = useFilter();
  const all = state.keywordMode === 'and';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={all}
      className={`flex cursor-pointer items-center gap-2 text-[14px] ${all ? 'text-blue' : 'text-text2'} ${tapTargetClass}`}
      onClick={() => dispatch({ type: 'SET_KEYWORD_MODE', payload: all ? 'or' : 'and' })}
    >
      Match all filters
      <span
        className={`relative h-5 w-9 rounded-full border ${all ? 'border-blue-fill bg-blue-fill' : 'border-border2 bg-bg3'}`}
      >
        <span
          className={`absolute top-0.5 size-3.5 rounded-full bg-on-fill [transition:left_0.15s] ${all ? 'left-4.5' : 'left-0.5'}`}
        />
      </span>
    </button>
  );
}

/**
 * Every keyword in its labelled group. `fold` makes each group open and close
 * (the phone's sheet, all open to start, a count of the chosen ones beside a
 * closed title); without it the groups stand side by side (the desktop panel).
 */
export function KeywordGroups({ fold = false }: { fold?: boolean }) {
  const { state } = useFilter();
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  return (
    <div className={fold ? 'flex flex-col gap-1' : 'grid grid-cols-3 gap-5'}>
      {KEYWORD_GROUPS.map((g) => {
        const open = !fold || !closed.has(g.id);
        const count = g.keywords.filter((k) => state.keywords.has(k)).length;
        return (
          <div
            key={g.id}
            role={fold ? undefined : 'group'}
            aria-label={fold ? undefined : g.title}
            className={fold ? 'rounded-xl border border-border' : undefined}
          >
            {fold ? (
              <button
                type="button"
                className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-3 text-left text-[14px] text-dark"
                aria-expanded={open}
                onClick={() =>
                  setClosed((c) => {
                    const next = new Set(c);
                    if (!next.delete(g.id)) next.add(g.id);
                    return next;
                  })
                }
              >
                <span className="flex-1">{g.title}</span>
                {count > 0 && <b className="text-[14px] font-semibold text-blue">{count}</b>}
                <span
                  className={`grid size-[1em] place-items-center leading-none text-text3 [transition:transform_0.2s] ${open ? 'rotate-90' : ''}`}
                >
                  {'\u203a'}
                </span>
              </button>
            ) : (
              <p aria-hidden="true" className="mb-3 text-[14px] font-normal text-dark">
                {g.title}
              </p>
            )}
            {open && (
              <div className={`grid gap-2 ${fold ? 'grid-cols-3 px-3 pb-3' : 'grid-cols-2'}`}>
                {g.keywords.map((id) => (
                  <KeywordTile key={id} id={id} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
