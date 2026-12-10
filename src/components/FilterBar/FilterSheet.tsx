import { pillClass } from './pillClasses';
import { tapTargetClass } from '../sharedClasses';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFilter } from '../../context/useFilter';
import { useFilteredWishlist } from '../../context/useFilteredWishlist';
import { useGames } from '../../context/useGames';
import { activeFilters } from '../../utils/relaxFilters';
import type { FilterField } from '../../utils/filterState';
import { filterToSearchParams } from '../../utils/filterUrl';
import { keepSectionInView } from '../../hooks/useKeepSectionInView';
import { KeywordGroups, MatchAllSwitch, PlayersBox } from './FilterOptions';
import DurationDropdown from './DurationDropdown';
import SortDropdown from './SortDropdown';
import SheetFrame from '../SheetFrame';
import { sheetMainClass } from '../formClasses';

// Search has its own box in the bar; the sheet holds, and clears, the rest.
const SHEET_FILTERS: readonly FilterField[] = ['duration', 'players', 'keywords'];

type OpenMenu = 'sort' | 'duration' | null;

/**
 * The phone's filters: one "Filters" button beside the search, so the sticky
 * bar stays a single row, and a bottom sheet with every choice laid out.
 * Picks apply as they are made; the sheet stays open until Done, which says
 * how many games the choices leave (once the collection is in: until then,
 * "Show games", as there is nothing to count yet).
 */
export default function FilterSheet({
  startOpen = false,
  startMenu = null,
}: {
  /** Mounted already open: the bar collapsed into this button while one of its menus was. */
  startOpen?: boolean;
  /** The menu that was open, when the sheet has the same one. */
  startMenu?: OpenMenu;
}) {
  const { state, dispatch, filteredGames } = useFilter();
  const filteredWishlist = useFilteredWishlist();
  const { collectionStatus } = useGames();
  const [open, setOpen] = useState(startOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  // The filters as they stood when the sheet opened, while it is open.
  const openedWith = useRef<string | null>(startOpen ? filterToSearchParams(state).toString() : null);
  const [menu, setMenu] = useState<OpenMenu>(startOpen ? startMenu : null);
  const toggleMenu = (m: OpenMenu) => setMenu((c) => (c === m ? null : m));

  const close = useCallback(() => {
    setOpen(false);
    setMenu(null);
    triggerRef.current!.focus();
  }, []);

  // A list that shrank under the sheet can leave the page scrolled past its
  // end, and the section's own correction can't move a page the lock holds
  // still. Once the lock lets go (its cleanup runs before this effect), put
  // the section's top back under the bar if the filters changed.
  useEffect(() => {
    if (open || openedWith.current === null) return;
    const changed = openedWith.current !== filterToSearchParams(state).toString();
    openedWith.current = null;
    const section = document.getElementById('collection');
    if (changed && section) keepSectionInView(section);
  }, [open, state]);

  // Search has its own box in the bar; the button counts, and Clear all
  // clears, the rest.
  // iOS's number pad has no Done key: a touch anywhere else in the open sheet puts it away.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const typing = document.activeElement;
      if (typing instanceof HTMLInputElement && e.target !== typing) typing.blur();
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const on = activeFilters(state).filter((f) => f.id !== 'search').length;
  const want = state.collection === 'want';
  const shown = want ? filteredWishlist.length : filteredGames.length;
  const counted = want || collectionStatus === 'loaded';

  function clearFilters() {
    dispatch({ type: 'CLEAR_FILTERS', payload: SHEET_FILTERS });
    // The button goes once nothing is on; keep focus in the sheet.
    doneRef.current!.focus();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${pillClass(on > 0, false)} shrink-0 ${tapTargetClass}`}
        aria-haspopup="dialog"
        onClick={() => {
          openedWith.current = filterToSearchParams(state).toString();
          setOpen(true);
        }}
      >
        {/* The dot is for the eye; the name reads "Filters 2". */}
        Filters
        {on > 0 && (
          <>
            <span aria-hidden="true"> ·</span> {on}
          </>
        )}
      </button>

      {open && (
        <SheetFrame
          title="Filters"
          onClose={close}
          footer={
            <div className="flex gap-2.5">
              {on > 0 && (
                <button
                  type="button"
                  className="h-11 flex-1 cursor-pointer rounded-xl border border-border bg-bg2 px-4 text-[14px] font-semibold text-text"
                  onClick={clearFilters}
                >
                  Clear all
                </button>
              )}
              <button ref={doneRef} type="button" className={sheetMainClass} onClick={close}>
                {counted ? `Show ${shown} ${shown === 1 ? 'game' : 'games'}` : 'Show games'}
              </button>
            </div>
          }
        >
          <div>
            <div className="flex gap-2">
              <SortDropdown
                isOpen={menu === 'sort'}
                onToggle={() => toggleMenu('sort')}
                fill
                className="min-w-0 flex-1"
                panelClass="right-0 left-0"
              />
              <DurationDropdown
                isOpen={menu === 'duration'}
                onToggle={() => toggleMenu('duration')}
                fill
                className="min-w-0 flex-1"
                panelClass="right-0 left-0"
              />
            </div>
            <div className="mt-3 flex min-h-11 items-center justify-between rounded-xl border border-border px-3">
              <span className="text-[14px] text-dark">Players</span>
              <PlayersBox />
            </div>
            <div className="mt-4 mb-2 flex items-center justify-between">
              <h3 className="text-[12px] font-semibold tracking-[1.5px] text-text3 uppercase">Keywords</h3>
              <MatchAllSwitch />
            </div>
            <KeywordGroups fold />
          </div>
        </SheetFrame>
      )}
    </>
  );
}
