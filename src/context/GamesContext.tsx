import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  askCards,
  askGames,
  keepCards,
  savedCards,
  savedGames,
  takeEarlyCards,
  takeEarlyGames,
} from '../client/gamesQuery';
import type { ApprovedCardsQuery, GamesQuery } from '../gql/graphql';
import { collectionWithBgg, indexBgg, toWishlistItem } from '../utils/bggInfo';
import { knownStatuses, readCollection } from '../utils/collectionAnswer';
import { readCards } from '../data/gameCards';
import { readPictures } from '../data/scorePictures';
import type { CollectionStatus } from '../data/types';
import { GamesContext } from './gamesContextValue';

/**
 * The answer, from network or service worker cache. Older clients saved it without a collection
 * or score pictures: none of them, then.
 */
type Answer = Omit<GamesQuery['games'], 'collection' | 'scorePictures'> & {
  collection?: GamesQuery['games']['collection'];
  scorePictures?: GamesQuery['games']['scorePictures'];
};

/** The latest of one query's answers. `loaded`: an ask of it has settled, or a saved copy shows. */
interface Latest<T> {
  data: T | null;
  loaded: boolean;
  /** `data` is the copy saved on an earlier visit, and the first ask is still out. */
  stale?: boolean;
  /** `data` is that copy, and no ask has answered since. */
  savedOnly?: boolean;
}

/** Shows a saved copy, unless an answer is already in. It is stale only while the ask is out. */
const withSaved = <T,>(last: Latest<T>, data: T): Latest<T> =>
  last.data ? last : { data, loaded: true, stale: !last.loaded, savedOnly: true };

const UNASKED = { data: null, loaded: false };

/** How far a query has got: `failed` once settled with nothing this build can read. */
const statusOf = (loaded: boolean, read: unknown): CollectionStatus => {
  if (!loaded) return 'loading';
  return read ? 'loaded' : 'failed';
};

/** One ask: the first, a reload's (`fresh`), or one more once the service worker takes control. */
interface Ask {
  n: number;
  fresh: boolean;
}

/** Whether the answer has a collection this build can read. */
const readable = (data: Answer | null): boolean => !!data?.collection && knownStatuses(data.collection);

/**
 * The games query and the cards' (`cardsStatus`), for the whole app. Saved answers show first,
 * marked `stale`. Asked again on `reload()` and `controllerchange`. A failed first ask with no saved
 * copy is `failed`. Any other failure keeps what's shown.
 */
export function GamesProvider({ children }: { children: ReactNode }) {
  const [answer, setAnswer] = useState<Latest<Answer>>(UNASKED);
  const [cards, setCards] = useState<Latest<ApprovedCardsQuery['approvedCards']>>(UNASKED);
  const [ask, setAsk] = useState<Ask>({ n: 0, fresh: false });
  const reload = useCallback(() => {
    // Asking again after a failure reads as loading, so that Try again is seen to work.
    setAnswer((last) => (readable(last.data) ? last : { ...last, loaded: false }));
    // Cards that never came read as loading again, so that Try again is seen to work.
    setCards((last) => (last.data ? last : { ...last, loaded: false }));
    setAsk((a) => ({ n: a.n + 1, fresh: true }));
  }, []);

  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    if (!worker) return;
    const again = () => setAsk((a) => ({ n: a.n + 1, fresh: false }));
    worker.addEventListener('controllerchange', again);
    return () => worker.removeEventListener('controllerchange', again);
  }, []);

  useEffect(() => {
    void savedGames().then((data) => {
      if (data && readable(data)) setAnswer((last) => withSaved(last, data));
    });
    void savedCards().then((data) => {
      if (data) setCards((last) => withSaved(last, data));
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const pending = (ask.n === 0 && takeEarlyGames()) || askGames(controller.signal, ask.fresh);
    void pending.then((result) => {
      if (controller.signal.aborted) return;
      setAnswer((last) =>
        result.ok
          ? { data: result.data.games, loaded: true }
          : { data: last.data, loaded: true, savedOnly: last.savedOnly },
      );
    });
    const pendingCards = (ask.n === 0 && takeEarlyCards()) || askCards(controller.signal, ask.fresh);
    void pendingCards.then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) void keepCards(result.data.approvedCards);
      setCards((last) =>
        result.ok
          ? { data: result.data.approvedCards, loaded: true }
          : { data: last.data, loaded: true, savedOnly: last.savedOnly },
      );
    });
    return () => controller.abort();
  }, [ask]);

  const value = useMemo(() => {
    const bgg = indexBgg(answer.data?.bgg ?? []);
    // A status this build doesn't know makes the whole answer unreadable, not a shorter list.
    const answered = readable(answer.data) ? answer.data?.collection : undefined;
    const { shelf, comingSoon } = readCollection(answered ?? []);
    return {
      wishlist: (answer.data?.wishlist ?? []).map((g) => toWishlistItem(g, bgg)),
      bgg,
      collection: collectionWithBgg(shelf, bgg),
      comingSoon: collectionWithBgg(comingSoon, bgg),
      cards: readCards(cards.data ?? []),
      pictures: readPictures(answer.data?.scorePictures ?? []),
      cardsStatus: statusOf(cards.loaded, cards.data),
      collectionStatus: statusOf(answer.loaded, answered),
      loaded: answer.loaded,
      stale: !!(answer.stale || cards.stale),
      savedOnly: !!(answer.savedOnly || cards.savedOnly),
      failed: answer.loaded && !answer.data,
      reload,
    };
  }, [answer, cards, reload]);

  return <GamesContext.Provider value={value}>{children}</GamesContext.Provider>;
}
