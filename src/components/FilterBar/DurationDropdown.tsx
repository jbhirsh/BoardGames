import { useFilter } from '../../context/useFilter';
import Dropdown from './Dropdown';
import { DurationOptions } from './FilterOptions';
import { TimeOptionIcon } from '../KeywordIcon';
import type { PillProps } from './pillProps';

export default function DurationDropdown({ isOpen, onToggle, fill, className, panelClass }: PillProps) {
  const { state } = useFilter();

  return (
    <Dropdown
      id="duration"
      label={
        <span className="inline-flex items-center">
          <span className="font-semibold text-text">Time</span>
          {state.duration === 'all' ? (
            <span className="ml-3 font-semibold text-blue">Any</span>
          ) : (
            <span className="ml-3 inline-flex items-center gap-1.5 font-semibold text-blue">
              <TimeOptionIcon value={state.duration} className="size-3.5 shrink-0 translate-y-px" />
              {`${state.duration} min`}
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
