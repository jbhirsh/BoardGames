import { useId, useRef, type ReactNode } from 'react';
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
 * The "Collection" view, arriving games below (ComingSoon). Stays mounted under
 * the wishlist, keeping the open row. Only visible carries `collection`. Loading
 * shows greys; failure says so, never "0 games". Polls use it (`poll`).
 */
export default function GameCollection({
  hidden = false,
  poll,
}: {
  hidden?: boolean;
  /** The poll's name in place of "Our Collection", its own button on the heading's line, and what sits under it. */
  poll?: { title: string; action: ReactNode; children: ReactNode };
}) {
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
              {poll ? poll.title : 'Our Collection'}
            </h2>
            {collectionStatus === 'loaded' && (
              <span className={sectionCountClass}>
                {filteredGames.length} {filteredGames.length === 1 ? 'game' : 'games'}
              </span>
            )}
          </div>
          {/* On the heading's line, beside the count it picks from. */}
          {!poll && <PollPill />}
          {!isPhone && <RandomPicker />}
          {poll?.action}
          <div className={sectionSwitchClass}>
            {!isPhone && !poll && <CollectionToggle />}
            {isPhone ? <ViewFlip /> : <ViewToggle />}
          </div>
        </div>
        {poll?.children}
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
      {!poll && <ComingSoon hidden={hidden} />}
    </>
  );
}
