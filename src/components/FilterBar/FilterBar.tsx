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

/** Sort and Time menus are at least word-wide: from the pill's left, or pill width. */
const menuClass = 'left-0 min-w-55 xl:right-0 xl:min-w-0';

/** The strip spans the page; content holds the collection column (main's `max-w-340` and gutters). */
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
 * The sticky filter bar, choices drawn once (FilterOptions.tsx): pills on
 * wide screens, a "Filters · N" sheet on phones. Single choices are radio
 * groups; Players is a number field.
 */
export default function FilterBar() {
  const [openDD, setOpenDD] = useState<OpenDD>(null);
  const isCompact = useIsPhone();

  function toggle(id: OpenDD) {
    setOpenDD((prev) => (prev === id ? null : id));
  }

  // Narrowing with a menu open opens the sheet at it; widening back leaves nothing open.
  const [wasCompact, setWasCompact] = useState(isCompact);
  const [carried, setCarried] = useState<OpenDD>(null);
  if (wasCompact !== isCompact) {
    setWasCompact(isCompact);
    setCarried(isCompact ? openDD : null);
    setOpenDD(null);
  }

  // Phone pills wrapped to two sticky rows; one button opens a sheet
  // instead.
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
      {/*
       * Search left, being fastest to a known game; fixed-width pills right,
       * menus as wide.
       */}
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
