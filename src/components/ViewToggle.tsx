import { useFilterDispatch, useFilterLayout } from '../context/useFilter';
import { GridIcon, ListIcon } from './Icons';
import Segmented from './Segmented';

export default function ViewToggle() {
  const { view } = useFilterLayout();
  const dispatch = useFilterDispatch();

  return (
    <Segmented
      label="View"
      value={view}
      onChange={(v) => dispatch({ type: 'SET_VIEW', payload: v })}
      items={[
        { key: 'grid', label: <GridIcon />, name: 'Grid view' },
        { key: 'list', label: <ListIcon />, name: 'List view' },
      ]}
    />
  );
}
