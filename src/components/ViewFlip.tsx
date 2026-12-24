import { useFilterDispatch, useFilterLayout } from '../context/useFilter';
import { GridIcon, ListIcon } from './Icons';
import { iconButtonClass } from './sharedClasses';

/**
 * A phone's rows-or-cards icon button at the heading's end, named for the view it switches to.
 * Wider screens use ViewToggle.
 */
export default function ViewFlip() {
  const { view } = useFilterLayout();
  const dispatch = useFilterDispatch();
  const toCards = view !== 'grid';
  return (
    <button
      type="button"
      className={iconButtonClass}
      aria-label={toCards ? 'Show as cards' : 'Show as rows'}
      title={toCards ? 'Show as cards' : 'Show as rows'}
      onClick={() => dispatch({ type: 'SET_VIEW', payload: toCards ? 'grid' : 'list' })}
    >
      {toCards ? <GridIcon /> : <ListIcon />}
    </button>
  );
}
