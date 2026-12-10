import { useFilter } from '../../context/useFilter';
import Dropdown from './Dropdown';
import { KeywordGroups, MatchAllSwitch } from './FilterOptions';
import type { PillProps } from './pillProps';

/** The desktop's Keywords pill: its panel holds the three groups side by side. */
export default function KeywordsDropdown({ isOpen, onToggle, fill, className, panelClass }: PillProps) {
  const { state } = useFilter();
  const n = state.keywords.size;

  return (
    <Dropdown
      id="keywords"
      label={
        <span className="inline-flex items-center">
          <span className="font-semibold text-text">Keywords</span>{' '}
          {n === 0 ? (
            <b className="font-semibold text-blue">
              <span className="sr-only">Any</span>
            </b>
          ) : (
            <b className="ml-2 font-semibold text-blue">
              <span
                aria-hidden="true"
                className="inline-grid size-5 place-items-center rounded-full bg-blue-bg text-[12px]"
              >
                {n}
              </span>
              <span className="sr-only">
                {n} {n === 1 ? 'keyword' : 'keywords'}
              </span>
            </b>
          )}
        </span>
      }
      isActive={false}
      valued
      isOpen={isOpen}
      onToggle={onToggle}
      fill={fill}
      className={className}
      panelClass={panelClass ?? 'right-0 w-190 max-w-[calc(100vw-2rem)]'}
    >
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[12px] font-semibold tracking-[1.5px] text-text3 uppercase">Keywords</span>
          <MatchAllSwitch />
        </div>
        <KeywordGroups />
      </div>
    </Dropdown>
  );
}
