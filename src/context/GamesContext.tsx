import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { askGames, takeEarlyGames } from '../client/gamesQuery';
import type { GamesQuery } from '../gql/graphql';
import { collectionWithBgg, indexBgg, toWishlistItem } from '../utils/bggInfo';
import { knownStatuses, readCollection } from '../utils/collectionAnswer';
import { readCards } from '../data/gameCards';
import { readPictures } from '../data/scorePictures';
import type { CollectionStatus } from '../data/types';
import { GamesContext } from './gamesContextValue';

/**
 * The answer, from network or service worker cache. Older clients saved it without collection,
 * cards (#517) or score pictures: none of them, then.
 */
type Answer = Omit<GamesQuery['games'], 'collection' | 'cards' | 'scorePictures'> & {
  collection?: GamesQuery['games']['collection'];
  cards?: GamesQuery['games']['cards'];
  scorePictures?: GamesQuery['games']['scorePictures'];
};

/** One ask: the first, a reload's (`fresh`), or one more once the service worker takes control. */
interface Ask {
  n: number;
  fresh: boolean;
}

/** Whether the answer has a collection this build can read. */
const readable = (data: Answer | null): boolean => !!data?.collection && knownStatuses(data.collection);

/**
 * The app-wide games query: wishlist, collection and BGG info. `reload()` after owner changes;
 * again on `controllerchange`, so first visits save offline. A failed first ask or collection-less
 * answer is `failed`, never no games. Failed later asks keep what's shown.
 */
export function GamesProvider({ children }: { children: ReactNode }) {
  const [answer, setAnswer] = useState<{ data: Answer | null; loaded: boolean }>({ data: null, loaded: false });
  const [ask, setAsk] = useState<Ask>({ n: 0, fresh: false });
  const reload = useCallback(() => {
    // Asking again after a failure reads as loading, so that Try again is seen to work.
    setAnswer((last) => (readable(last.data) ? last : { ...last, loaded: false }));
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
    const controller = new AbortController();
    const pending = (ask.n === 0 && takeEarlyGames()) || askGames(controller.signal, ask.fresh);
    void pending.then((result) => {
      if (controller.signal.aborted) return;
      setAnswer((last) => ({ data: result.ok ? result.data.games : last.data, loaded: true }));
    });
    return () => controller.abort();
  }, [ask]);

  const value = useMemo(() => {
    const bgg = indexBgg(answer.data?.bgg ?? []);
    // A status this build doesn't know makes the whole answer unreadable, not a shorter list.
    const answered = readable(answer.data) ? answer.data?.collection : undefined;
    const { shelf, comingSoon } = readCollection(answered ?? []);
    let collectionStatus: CollectionStatus = 'loading';
    if (answer.loaded) collectionStatus = answered ? 'loaded' : 'failed';
    return {
      wishlist: (answer.data?.wishlist ?? []).map((g) => toWishlistItem(g, bgg)),
      bgg,
      collection: collectionWithBgg(shelf, bgg),
      comingSoon: collectionWithBgg(comingSoon, bgg),
      cards: readCards(answer.data?.cards ?? []),
      pictures: readPictures(answer.data?.scorePictures ?? []),
      collectionStatus,
      loaded: answer.loaded,
      failed: answer.loaded && !answer.data,
      reload,
    };
  }, [answer, reload]);

  return <GamesContext.Provider value={value}>{children}</GamesContext.Provider>;
}
