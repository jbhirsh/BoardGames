import { useFilter } from '../../context/useFilter';
import Dropdown from './Dropdown';
import { SortOptions } from './FilterOptions';
import { SORT_OPTIONS } from '../../data/keywords';
import type { PillProps } from './pillProps';

/** The sort as the pill says it: short, so it fits beside the caret. */
const PILL_LABELS: Record<string, string> = {
  group: 'By type',
  quick: 'Quickest',
  long: 'Longest',
  votes: 'Votes',
};

export default function SortDropdown({ isOpen, onToggle, fill, className, panelClass }: PillProps) {
  const { state } = useFilter();
  const picked = SORT_OPTIONS.find((o) => o.value === state.baseSort);
  const current = PILL_LABELS[state.baseSort] ?? picked?.label ?? 'Sort';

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
