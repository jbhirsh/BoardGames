import { useState, type ReactNode } from 'react';
import DurationDropdown from './DurationDropdown';
import PlayersField from './PlayersField';
import KeywordsDropdown from './KeywordsDropdown';
import SortDropdown from './SortDropdown';
import SearchInput from './SearchInput';
import SearchChips from './SearchChips';
import FilterSheet from './FilterSheet';
import { useIsPhone } from '../../hooks/useIsPhone';

type OpenDD = 'duration' | 'keywords' | 'sort' | null;

/** Each pill: an equal share of what the fixed-width search leaves, shrinking with the row. */
const pillWidth = 'min-w-0 flex-1';

/** Sort and Time open a menu at least as wide as its words: from the pill's left edge, or as wide as the pill once it is. */
const menuClass = 'left-0 min-w-55 xl:right-0 xl:min-w-0';

/** The bar's strip runs the page's width; what is in it is held to the collection's own column (main's `max-w-340` and gutters). */
function Bar({ children }: { children: ReactNode }) {
  return (
    <div className="filterbar relative border-b border-border bg-bg sm:static">
      <div className="mx-auto flex w-full max-w-340 flex-nowrap items-center gap-2 px-gutter py-2 sm:py-2.5">
        {children}
      </div>
      <div className="mx-auto w-full max-w-340 px-gutter empty:hidden has-[ul]:pb-2 sm:has-[ul]:pb-2.5">
        <SearchChips />
      </div>
    </div>
  );
}

/**
 * The sticky filter bar both lists share. Its choices are drawn once
 * (FilterOptions.tsx) for two homes: dropdown pills on a wide screen, and
 * at phone widths (useIsPhone) a "Filters · N" button
 * beside the search that opens a bottom sheet (FilterSheet), so the bar
 * stays one row; there the active tags scroll away with the page (App.tsx).
 * The single-choice dropdowns are radio groups (RadioOptions); Players is a
 * field you type a number into.
 */
export default function FilterBar() {
  const [openDD, setOpenDD] = useState<OpenDD>(null);
  const isCompact = useIsPhone();

  function toggle(id: OpenDD) {
    setOpenDD((prev) => (prev === id ? null : id));
  }

  // The bar collapsing into the Filters button (the window narrowing) with a menu open opens the sheet, at that menu: the
  // menu is carried across, and let go of on the way back, so widening again leaves nothing open.
  const [wasCompact, setWasCompact] = useState(isCompact);
  const [carried, setCarried] = useState<OpenDD>(null);
  if (wasCompact !== isCompact) {
    setWasCompact(isCompact);
    setCarried(isCompact ? openDD : null);
    setOpenDD(null);
  }

  // On a phone the pills wrapped onto two rows of a sticky bar; there, one
  // button opens a sheet holding all of them.
  if (isCompact) {
    return (
      <Bar>
        <SearchInput />
        <FilterSheet
          startOpen={carried !== null}
          startMenu={carried === 'sort' || carried === 'duration' ? carried : null}
        />
      </Bar>
    );
  }

  return (
    <Bar>
      {/* Search leads on the left: it is the fastest way to a known game; the
          pills sit at the right, each a fixed width with its menu as wide. */}
      <SearchInput />
      <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2">
        <SortDropdown
          isOpen={openDD === 'sort'}
          onToggle={() => toggle('sort')}
          fill
          className={pillWidth}
          panelClass={menuClass}
        />
        <DurationDropdown
          isOpen={openDD === 'duration'}
          onToggle={() => toggle('duration')}
          fill
          className={pillWidth}
          panelClass={menuClass}
        />
        <PlayersField className={pillWidth} />
        <KeywordsDropdown
          isOpen={openDD === 'keywords'}
          onToggle={() => toggle('keywords')}
          fill
          className={pillWidth}
        />
      </div>
    </Bar>
  );
}
