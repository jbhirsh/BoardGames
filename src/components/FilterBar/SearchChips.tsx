import { useFilter } from '../../context/useFilter';
import { parseSearch } from '../../utils/searchQuery';

/**
 * Chips for what a search matched beyond names (keyword, players, time). None,
 * nothing.
 */
export default function SearchChips() {
  const { state } = useFilter();
  const { chips } = parseSearch(state.search);
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Search understood as" className="m-0 flex list-none flex-wrap gap-2 p-0">
      {chips.map((c, i) => (
        <li
          key={`${c.kind}-${i}`}
          className="inline-flex h-6 items-center rounded-full bg-blue-bg px-2.5 text-[12px] font-medium text-blue"
        >
          {c.label}
        </li>
      ))}
    </ul>
  );
}
