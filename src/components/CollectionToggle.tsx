import { useFilterDispatch, useFilterLayout } from '../context/useFilter';
import { focusSection } from '../client/focus';
import type { CollectionMode } from '../data/types';
import Segmented from './Segmented';

/** Own / Want segmented control. The filter bar applies to whichever is selected. */
export default function CollectionToggle() {
  const { collection: mode } = useFilterLayout();
  const dispatch = useFilterDispatch();

  function choose(next: CollectionMode) {
    dispatch({ type: 'SET_COLLECTION', payload: next });
    // This control hides its own section, dropping focus to body; hand it to
    // the shown twin after render.
    focusSection(`${next}-toggle`);
  }

  return (
    <Segmented
      label="Which games to show"
      value={mode}
      onChange={choose}
      items={[
        { key: 'own', label: 'Collection', focusTarget: 'own-toggle' },
        { key: 'want', label: 'Wishlist', focusTarget: 'want-toggle' },
      ]}
    />
  );
}
