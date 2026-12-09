import { useFilter } from '../../context/useFilter';
import Dropdown from './Dropdown';
import { SortOptions } from './FilterOptions';
import type { BaseSort } from '../../data/types';
import type { PillProps } from './pillProps';

/** The sort as the pill says it: short, so it fits beside the caret. */
const PILL_LABELS: Record<BaseSort, string> = {
  az: 'A\u2192Z',
  group: 'By type',
  quick: 'Quickest',
  long: 'Longest',
  votes: 'Votes',
};

export default function SortDropdown({ isOpen, onToggle, fill, className, panelClass }: PillProps) {
  const { state } = useFilter();
  const current = PILL_LABELS[state.baseSort];

  return (
    <Dropdown
      id="sort"
      label={
        <span className="inline-flex items-center">
          <span className="font-semibold text-text">Sort</span>{' '}
          <b className="ml-3 font-semibold text-blue">{current}</b>
        </span>
      }
      isActive={false}
      valued
      isOpen={isOpen}
      onToggle={onToggle}
      fill={fill}
      className={className}
      panelClass={panelClass}
    >
      <SortOptions onPicked={onToggle} />
    </Dropdown>
  );
}
