// The reader's search toolbar and its results bar (PdfReader.tsx).
import type { ReactNode, RefObject, SubmitEvent } from 'react';
import { tapTargetClass, toolButtonClass } from './sharedClasses';
import { SearchIcon } from './Icons';
import { CloseIcon } from './RulebookIcons';
import Clearable from './Clearable';

const barClass = 'pdf-search sticky top-[env(safe-area-inset-top,0px)] z-2 border-b border-border bg-surface';

/** The Rule Helper's button, in the middle of the bar whatever else is in it. */
function Middle({ children }: { children: ReactNode }) {
  return <span className="absolute top-1/2 left-1/2 -translate-1/2">{children}</span>;
}

/** The bar while there is no rulebook to search: loading, failed or offline. */
export function BarRow({ middle, actions }: { middle: ReactNode; actions?: ReactNode }) {
  return (
    <div className={barClass}>
      <div className="relative flex h-11 items-center justify-end gap-1 px-1.5">
        <Middle>{middle}</Middle>
        {actions}
      </div>
    </div>
  );
}

export function SearchBar({
  middle,
  hidden,
  open,
  onOpen,
  query,
  onQuery,
  onClose,
  onSubmit,
  ready,
  fieldRef,
  magnifierRef,
  actions,
}: {
  /** What sits in the middle of the bar, staying there while searching. */
  middle?: ReactNode;
  hidden: boolean;
  open: boolean;
  onOpen: () => void;
  query: string;
  onQuery: (query: string) => void;
  /** Puts the field away along with the search. */
  onClose: () => void;
  onSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
  /** Whether the rulebook has loaded, to search. */
  ready: boolean;
  fieldRef: RefObject<HTMLInputElement | null>;
  magnifierRef: RefObject<HTMLButtonElement | null>;
  actions?: ReactNode;
}) {
  return (
    // A slim top bar hiding on scroll down, back on up, kept during search; inert when hidden.
    // Results show in a bottom bar.
    <div
      className={`${barClass} [transition:transform_0.2s] motion-reduce:transition-none ${hidden ? '-translate-y-full' : ''}`}
      inert={hidden}
    >
      {open ? (
        <form role="search" className="relative flex h-11 items-center gap-3 px-1.5" onSubmit={onSubmit}>
          {/* Short of the middle, which stays the button's. */}
          <Clearable
            value={query}
            onClear={() => onQuery('')}
            className={`h-11 ${middle ? 'mr-auto w-[calc(50%-112px)]' : 'flex-1'}`}
          >
            <label className="flex h-11 items-center">
              <input
                className="h-8 min-w-0 flex-1 rounded-control border border-field bg-bg px-3 text-[16px] text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue"
                type="search"
                aria-label="Search the rulebook"
                placeholder="Search the rulebook"
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                enterKeyHint="search"
                ref={fieldRef}
              />
            </label>
          </Clearable>
          {middle && <Middle>{middle}</Middle>}
          <button
            type="submit"
            className={`${toolButtonClass} ${tapTargetClass} disabled:cursor-default disabled:opacity-50`}
            aria-label="Search"
            disabled={!ready}
          >
            <SearchIcon />
          </button>
          <button
            type="button"
            className={`${toolButtonClass} ${tapTargetClass}`}
            aria-label="Close search"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </form>
      ) : (
        <div className="relative flex h-11 items-center justify-between gap-2 px-1.5">
          <button
            ref={magnifierRef}
            type="button"
            className={`${toolButtonClass} ${tapTargetClass}`}
            aria-label="Search the rulebook"
            disabled={!ready}
            onClick={onOpen}
          >
            <SearchIcon />
          </button>
          {middle && <Middle>{middle}</Middle>}
          <span className="flex items-center gap-1">{actions}</span>
        </div>
      )}
    </div>
  );
}

export function SearchResults({
  status,
  searching,
  matches,
  onStep,
}: {
  status: string;
  searching: boolean;
  matches: number;
  onStep: (by: number) => void;
}) {
  return (
    // Kept while empty (late live regions go unread), taking no room. It sticks above the dock where there is one.
    // Beside the Ask AI pill, its arrows stop short of the pill's corner.
    <div
      className={`pdf-search-results flex items-center justify-between gap-2 ${status ? 'sticky bottom-[env(safe-area-inset-bottom,0px)] z-2 min-h-11 border-t border-border bg-surface px-3 py-1 [body:has([data-ask-pill])_&]:pr-32 sm:[body:has([data-ask-pill])_&]:pr-38 [body:has([data-dock])_&]:bottom-(--dock-peek)' : 'pdf-search-results--idle'}`}
    >
      <p className="text-[14px] text-text2" role="status">
        {status}
      </p>
      {!searching && matches > 1 && (
        <span className="flex flex-none gap-3">
          <button
            type="button"
            className={`${toolButtonClass} ${tapTargetClass} text-[22px]`}
            aria-label="Previous match"
            onClick={() => onStep(-1)}
          >
            &uarr;
          </button>
          <button
            type="button"
            className={`${toolButtonClass} ${tapTargetClass} text-[22px]`}
            aria-label="Next match"
            onClick={() => onStep(1)}
          >
            &darr;
          </button>
        </span>
      )}
    </div>
  );
}
