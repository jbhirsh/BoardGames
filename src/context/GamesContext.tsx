import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { askGames, takeEarlyGames } from '../client/gamesQuery';
import type { GamesQuery } from '../gql/graphql';
import { collectionWithBgg, indexBgg, toWishlistItem } from '../utils/bggInfo';
import { knownStatuses, readCollection, type BuildFiles } from '../utils/collectionAnswer';
import type { CollectionStatus } from '../data/types';
import { GamesContext } from './gamesContextValue';

/** Each rulebook's size by its path, and the box art's paths, written in at build time (vite.config.ts). */
declare const __RULEBOOK_SIZES__: Readonly<Record<string, number>>;
declare const __BOX_ART__: readonly string[];
const FILES: BuildFiles = { rulebooks: __RULEBOOK_SIZES__, art: new Set(__BOX_ART__) };

/**
 * The answer as it may come: the network's, or the service worker's saved
 * copy, which a client from before the query carried the collection saved
 * without it.
 */
type Answer = Omit<GamesQuery['games'], 'collection'> & { collection?: GamesQuery['games']['collection'] };

/** One ask: the first, a reload's (`fresh`), or one more once the service worker takes control. */
interface Ask {
  n: number;
  fresh: boolean;
}

/**
 * The games query, for the whole app: the wishlist, the collection (the
 * shelf and Coming Soon, through utils/collectionAnswer.ts) and what
 * BoardGameGeek says of each game. Its first ask is the one main.tsx began
 * as the page loaded (client/gamesQuery.ts); it asks again on `reload()`,
 * for the network's answer, after the owner changes the wishlist or from a
 * Try again; and once more, as any page would, when the service worker
 * takes control of the page (`controllerchange`: it calls clients.claim()
 * once installed), so that a first visit, whose ask went past a worker not
 * yet in charge, has an answer saved for the next one offline.
 *
 * Until it answers nothing of it shows, and the collection is `loading`; a
 * failed answer settles it with nothing (`failed`, and the collection
 * `failed`), as does a saved answer without the collection, which must
 * read as "didn't load", never as no games. A failed later ask keeps what
 * the page already shows.
 */
export function GamesProvider({ children }: { children: ReactNode }) {
  const [answer, setAnswer] = useState<{ data: Answer | null; loaded: boolean }>({ data: null, loaded: false });
  const [ask, setAsk] = useState<Ask>({ n: 0, fresh: false });
  const reload = useCallback(() => setAsk((a) => ({ n: a.n + 1, fresh: true })), []);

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
    const answered =
      answer.data?.collection && knownStatuses(answer.data.collection) ? answer.data.collection : undefined;
    const { shelf, comingSoon } = readCollection(answered ?? [], FILES);
    let collectionStatus: CollectionStatus = 'loading';
    if (answer.loaded) collectionStatus = answered ? 'loaded' : 'failed';
    return {
      wishlist: (answer.data?.wishlist ?? []).map((g) => toWishlistItem(g, bgg)),
      bgg,
      collection: collectionWithBgg(shelf, bgg),
      comingSoon: collectionWithBgg(comingSoon, bgg),
      collectionStatus,
      loaded: answer.loaded,
      failed: answer.loaded && !answer.data,
      reload,
    };
  }, [answer, reload]);

  return <GamesContext.Provider value={value}>{children}</GamesContext.Provider>;
}
