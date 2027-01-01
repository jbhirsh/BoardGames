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
import { useLockedFilters, usePollVote } from '../../context/pollContext';
import { present } from '../../../shared/must.ts';
import Clearable from '../Clearable';

// The filter choices, once for wide dropdowns (close on pick) and phone
// sheet (until Done).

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
  // A poll's games have votes, as the wishlist's do.
  const onPoll = usePollVote() !== null;
  const options = SORT_OPTIONS.filter((o) => sortAllowed(o.value, state.collection) || (onPoll && o.value === 'votes'));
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

/** A blue "Any" until a number is typed. */
export function PlayersInput({ className, id }: { className: string; id?: string }) {
  const { state, dispatch } = useFilter();
  const locked = useLockedFilters().players;
  // A player count typed in the search stands in for the pill's while it is there. A locked one stays.
  const named = locked ? 0 : parseSearch(state.search).players;
  const n = named || state.players;
  return (
    <input
      id={id}
      readOnly={locked || named > 0}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label="Number of players"
      placeholder="Any"
      className={className}
      value={n === 0 ? '' : String(n)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        if (locked || named > 0) return;
        const digits = e.target.value.replace(/\D/g, '');
        dispatch({ type: 'SET_PLAYERS', payload: Math.min(MAX_PLAYERS, Number(digits)) });
      }}
    />
  );
}

/** The phone sheet's player count: one rounded box, typed on iOS's own number keypad. 16px as iOS zooms into smaller text; the grey Any stays small. */
export function PlayersBox() {
  const id = useId();
  const { state, dispatch } = useFilter();
  // Nothing to clear in a locked count, or one the search names.
  const held = useLockedFilters().players || parseSearch(state.search).players !== 0;
  return (
    <Clearable
      own
      value={held || state.players === 0 ? '' : String(state.players)}
      onClear={() => dispatch({ type: 'SET_PLAYERS', payload: 0 })}
    >
      <label
        htmlFor={id}
        className={`inline-flex items-center rounded-full border border-field bg-bg2 px-0.5 focus-within:border-blue focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue ${tapTargetClass}`}
      >
        <PlayersInput
          id={id}
          className="h-7 w-20 bg-transparent p-0 text-center text-[16px] font-semibold text-blue outline-none placeholder:text-[14px] placeholder:font-semibold placeholder:text-blue focus:placeholder:text-transparent"
        />
      </label>
    </Clearable>
  );
}

/** A keyword tile: hover or tap shows its meaning tip (tap also chooses). */
function KeywordTile({ id }: { id: KeywordId }) {
  const { state, dispatch } = useFilter();
  const sel = state.keywords.has(id);
  const locked = useLockedFilters().keywords.has(id);
  const tipId = useId();
  const [tile, setTile] = useState<HTMLButtonElement | null>(null);
  const [tip, setTip] = useState(false);
  useEffect(() => {
    if (!tip) return;
    const away = (e: PointerEvent) => {
      if (!present(tile).contains(e.target as Node)) setTip(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [tip, tile]);
  return (
    <>
      <button
        ref={setTile}
        type="button"
        className={`flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[12px] [transition:background_0.12s,color_0.12s,border-color_0.12s] disabled:cursor-default ${sel ? 'border-blue-tint/35 bg-blue-bg font-medium text-blue' : 'border-border bg-bg2 text-text2 hover:text-text'}`}
        aria-pressed={sel}
        disabled={locked}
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
 * Keywords by labelled group. `fold` makes groups collapsible with chosen
 * counts (phone); else side by side.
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
