// The reader's search toolbar and its results bar (PdfReader.tsx).
import type { ReactNode, RefObject, SubmitEvent } from 'react';
import { tapTargetClass, toolButtonClass } from './sharedClasses';
import { SearchIcon } from './Icons';
import { CloseIcon } from './RulebookIcons';

export function SearchBar({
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
    // A slim top bar hiding on scroll down, back on up, kept during
    // search; inert when hidden. Results show in a bottom bar.
    <div
      className={`pdf-search sticky top-[env(safe-area-inset-top,0px)] z-2 border-b border-border bg-surface [transition:transform_0.2s] motion-reduce:transition-none ${hidden ? '-translate-y-full' : ''}`}
      inert={hidden}
    >
      {open ? (
        <form role="search" className="flex h-11 items-center gap-3 px-1.5" onSubmit={onSubmit}>
          <label className="flex h-11 min-w-0 flex-1 items-center">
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
        <div className="flex h-11 items-center justify-between gap-2 px-1.5">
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
    // Kept while empty (late live regions go unread), taking no room. It sticks level with the Ask AI pill, so its
    // arrows stop short of the pill's corner.
    <div
      className={`pdf-search-results flex items-center justify-between gap-2 ${status ? 'sticky bottom-[env(safe-area-inset-bottom,0px)] z-2 min-h-10 border-t border-border bg-surface px-3 py-1 [body:has([data-ask-pill])_&]:pr-32 sm:[body:has([data-ask-pill])_&]:pr-36' : 'pdf-search-results--idle'}`}
    >
      <p className="text-[14px] text-text2" role="status">
        {status}
      </p>
      {!searching && matches > 1 && (
        <span className="flex flex-none gap-1">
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
