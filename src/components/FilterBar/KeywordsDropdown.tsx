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
          <b className={`font-semibold text-blue ${n === 0 ? '' : 'ml-3'}`}>
            {n === 0 ? <span className="sr-only">Any</span> : `${n} ${n === 1 ? 'keyword' : 'keywords'}`}
          </b>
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
