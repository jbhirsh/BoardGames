import { useFilter } from '../../context/useFilter';
import Dropdown from './Dropdown';
import { DurationOptions } from './FilterOptions';
import { TimeOptionIcon } from '../KeywordIcon';
import type { PillProps } from './pillProps';
import { parseSearch } from '../../utils/searchQuery';
import { timeLabel } from '../../utils/timeLabel';

export default function DurationDropdown({ isOpen, onToggle, fill, className, panelClass }: PillProps) {
  const { state } = useFilter();
  // A time typed in the search stands in for the pill's while it is there.
  const named = parseSearch(state.search).mins;

  return (
    <Dropdown
      id="duration"
      label={
        <span className="inline-flex items-center">
          <span className="font-semibold text-text">Time</span>
          {named > 0 ? (
            <span className="ml-3 font-semibold text-blue">{timeLabel(0, named)}</span>
          ) : state.duration === 'all' ? (
            <span className="ml-3 font-semibold text-blue">Any</span>
          ) : (
            <span className="ml-3 inline-flex items-center gap-1.5 font-semibold text-blue">
              <TimeOptionIcon value={state.duration} className="size-3.5 shrink-0 translate-y-px" />
              {timeLabel(0, state.duration)}
            </span>
          )}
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
      <DurationOptions onPicked={onToggle} />
    </Dropdown>
  );
}
