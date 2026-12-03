import { useState } from 'react';
import DurationDropdown from './DurationDropdown';
import PlayersField from './PlayersField';
import KeywordsDropdown from './KeywordsDropdown';
import SortDropdown from './SortDropdown';
import SearchInput from './SearchInput';
import FilterSheet from './FilterSheet';
import { useIsPhone } from '../../hooks/useIsPhone';

type OpenDD = 'duration' | 'keywords' | 'sort' | null;

/** Each pill: an equal share of a narrow row, and a fixed width once there is room for all four on one line. */
const pillWidth = 'min-w-36 flex-1 xl:w-45 xl:flex-none';

/**
 * The sticky filter bar both lists share. Its choices are drawn once
 * (FilterOptions.tsx) for two homes: dropdown pills on a wide screen, and
 * at phone width (520px and under, useIsPhone) a "Filters · N" button
 * beside the search that opens a bottom sheet (FilterSheet), so the bar
 * stays one row; there the active tags scroll away with the page (App.tsx).
 * The single-choice dropdowns are radio groups (RadioOptions); Players is a
 * field you type a number into.
 */
export default function FilterBar() {
  const [openDD, setOpenDD] = useState<OpenDD>(null);
  const isPhone = useIsPhone();

  function toggle(id: OpenDD) {
    setOpenDD((prev) => (prev === id ? null : id));
  }

  // On a phone the pills wrapped onto two rows of a sticky bar; there, one
  // button opens a sheet holding all of them.
  if (isPhone) {
    return (
      <div className="filterbar relative flex flex-nowrap items-center gap-2 border-b border-border bg-bg px-gutter py-2 sm:static sm:flex-wrap sm:py-2.5">
        <SearchInput />
        <FilterSheet />
      </div>
    );
  }

  return (
    <div className="filterbar relative flex flex-nowrap items-center gap-2 border-b border-border bg-bg px-gutter py-2 sm:static sm:flex-wrap sm:py-2.5">
      {/* Search leads on the left: it is the fastest way to a known game; the
          pills sit at the right, each a fixed width with its menu as wide. */}
      <SearchInput />
      <div className="flex w-full flex-wrap items-center gap-2 xl:ml-auto xl:w-auto xl:flex-nowrap">
        <SortDropdown
          isOpen={openDD === 'sort'}
          onToggle={() => toggle('sort')}
          fill
          className={pillWidth}
          panelClass="right-0 left-0"
        />
        <DurationDropdown
          isOpen={openDD === 'duration'}
          onToggle={() => toggle('duration')}
          fill
          className={pillWidth}
          panelClass="right-0 left-0"
        />
        <PlayersField className={pillWidth} />
        <KeywordsDropdown
          isOpen={openDD === 'keywords'}
          onToggle={() => toggle('keywords')}
          fill
          className={pillWidth}
        />
      </div>
    </div>
  );
}
