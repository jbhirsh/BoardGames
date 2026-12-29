import { useId, useRef } from 'react';
import { useFilterResults } from '../context/useFilter';
import { useGames } from '../context/useGames';
import { useIsPhone } from '../hooks/useIsPhone';
import ViewToggle from './ViewToggle';
import ViewFlip from './ViewFlip';
import CollectionToggle from './CollectionToggle';
import GlidingResults from './GlidingResults';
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

/** The collection as rows or cards, from the results GlidingResults shows. */
function List({ isPhone }: { isPhone: boolean }) {
  const { state } = useFilterResults();
  return state.view === 'grid' ? <GridView /> : isPhone ? <PhoneListView /> : <ListView />;
}

/**
 * The "Collection" view, arriving games below in their own section
 * (ComingSoon). Stays mounted, hidden under the wishlist, keeping the expanded
 * row; only visible carries `collection`. While loading, greys, no count; on
 * failure says so, never "0 games".
 */
export default function GameCollection({ hidden = false }: { hidden?: boolean }) {
  const { state, filteredGames } = useFilterResults();
  const { collectionStatus, reload } = useGames();
  // Phones use their own list (table too narrow), with Pick and Own/Want in
  // PhoneNav and ViewFlip.
  const isPhone = useIsPhone();
  const sectionRef = useRef<HTMLElement>(null);
  const titleId = useId();
  return (
    <>
      {/*
       * #collection links land clear of the header: the 91px fallback is the
       * phone bar's height; low beats hidden.
       */}
      <section
        id={hidden ? undefined : 'collection'}
        className="scroll-mt-(--thead-top,91px)"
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
        {/* Keeps the section's top in reach too, as the list it shows lags the filters. */}
        <GlidingResults section={sectionRef} active={!hidden}>
          {collectionStatus === 'loaded' && <List isPhone={isPhone} />}
        </GlidingResults>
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
