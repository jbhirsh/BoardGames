import { useId, useRef } from 'react';
import { useFilterResults } from '../context/useFilter';
import { useGames } from '../context/useGames';
import { useKeepSectionInView } from '../hooks/useKeepSectionInView';
import { useIsPhone } from '../hooks/useIsPhone';
import ViewToggle from './ViewToggle';
import ViewFlip from './ViewFlip';
import CollectionToggle from './CollectionToggle';
import GridView from './GridView';
import ListView from './ListView';
import PhoneListView from './PhoneListView';
import RandomPicker from './RandomPicker';
import ComingSoon from './ComingSoon';
import Notice from './Notice';
import PollPill from './PollPill';
import { LoadingCards, LoadingRows } from './LoadingList';
import {
  sectionCountClass,
  sectionHeadClass,
  sectionNameClass,
  sectionSwitchClass,
  sectionTitleClass,
} from './sharedClasses';

/**
 * The "We own" view, with what's on its way listed under it (ComingSoon, a
 * section of its own, so nothing that reads the collection reads those).
 * Stays mounted while the wishlist is showing (just hidden) so its expanded
 * row survives a toggle; only the visible section carries the `collection`
 * anchor id. The collection comes with the games query: until it is in, the
 * list is grey cards or rows and the count is left off, and with no answer
 * (none saved, or a saved one from before the query carried it) it says the
 * collection didn't load, with Try again, never "0 games".
 */
export default function GameCollection({ hidden = false }: { hidden?: boolean }) {
  const { state, filteredGames } = useFilterResults();
  const { collectionStatus, reload } = useGames();
  // A phone's list is its own (PhoneListView, a line a game): the table has
  // too few columns to be useful there. Its Pick for us and Own/Want move to
  // the bar along the bottom (PhoneNav), leaving the heading one line, with
  // a quiet rows-or-cards switch at its end (ViewFlip).
  const isPhone = useIsPhone();
  const sectionRef = useRef<HTMLElement>(null);
  const titleId = useId();
  useKeepSectionInView(sectionRef, !hidden);

  return (
    <>
      {/* A #collection link lands here, clear of the sticky header: its 91px
          fallback, before useStickyOffset has measured it, is the phone bar's
          height, as landing a little low is better than under the bar. */}
      <section
        id={hidden ? undefined : 'collection'}
        className="min-h-svh scroll-mt-(--thead-top,91px)"
        ref={sectionRef}
        hidden={hidden}
        aria-labelledby={titleId}
      >
        <div className={sectionHeadClass}>
          <div className={sectionNameClass}>
            <h2 className={sectionTitleClass} id={titleId} tabIndex={-1} data-focus-target="title">
              Our Collection
            </h2>
            {collectionStatus === 'loaded' && (
              <span className={sectionCountClass}>
                {filteredGames.length} {filteredGames.length === 1 ? 'game' : 'games'}
              </span>
            )}
          </div>
          {/* On the heading's line, beside the count it picks from. */}
          <PollPill />
          {!isPhone && <RandomPicker />}
          <div className={sectionSwitchClass}>
            {!isPhone && <CollectionToggle />}
            {isPhone ? <ViewFlip /> : <ViewToggle />}
          </div>
        </div>
        {collectionStatus === 'loaded' &&
          (state.view === 'grid' ? <GridView /> : isPhone ? <PhoneListView /> : <ListView />)}
        {collectionStatus === 'loading' &&
          (state.view === 'grid' ? (
            <LoadingCards label="Loading the collection" />
          ) : (
            <LoadingRows label="Loading the collection" />
          ))}
        {collectionStatus === 'failed' && (
          <Notice tone="error" action={{ label: 'Try again', onClick: reload }}>
            The collection didn't load. Check your connection and try again.
          </Notice>
        )}
      </section>
      <ComingSoon hidden={hidden} />
    </>
  );
}
