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
    // This control sits inside the section it just hid, which would drop
    // keyboard focus to the body; hand it to the twin control in the section
    // now showing (the one carrying the anchor id) once it has rendered.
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
