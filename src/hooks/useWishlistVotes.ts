import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getAnonId } from '../client/anonId';
import { request } from '../client/graphql';
import { VoteDocument, WishlistVotesDocument } from '../gql/graphql';

export interface VotesSnapshot {
  counts: Record<string, number>;
  myVotes: Set<string>;
  loaded: boolean;
}

interface UseWishlistVotesReturn extends VotesSnapshot {
  toggle: (itemId: string) => Promise<void>;
  /** The counts couldn't be read: they are unknown, not zero. */
  loadFailed: boolean;
  /** Asks for the counts again. */
  reload: () => void;
  /** The entry whose last vote didn't save, or null. */
  failedVote: string | null;
  retryVote: () => void;
  /** Puts the failed vote's line away. */
  dismissVote: () => void;
}

/** The votes API caps one request at 100 ids; larger sets go in batches. */
export const VOTES_BATCH = 100;

async function fetchVotes(ids: readonly string[], anonId: string, signal: AbortSignal): Promise<VotesSnapshot> {
  const counts: Record<string, number> = {};
  const myVotes = new Set<string>();
  for (let i = 0; i < ids.length; i += VOTES_BATCH) {
    const batch = ids.slice(i, i + VOTES_BATCH);
    const result = await request(WishlistVotesDocument, { ids: batch, anonId }, signal);
    if (!result.ok) throw new Error(signal.aborted ? 'aborted' : result.error);
    for (const { id, count } of result.data.wishlistVotes.counts) counts[id] = count;
    for (const id of result.data.wishlistVotes.myVotes) myVotes.add(id);
  }
  return { counts, myVotes, loaded: true };
}

// No ids, nothing to fetch: return this fixed loaded view rather than set state in the effect
// (react-hooks/set-state-in-effect).
const EMPTY_SNAPSHOT: VotesSnapshot = {
  counts: {},
  myVotes: new Set(),
  loaded: true,
};

/**
 * Loads vote counts for `itemIds` with an optimistic `toggle`. `itemIds` must be stable (the fixed
 * `WISHLIST_IDS`): changing sets is unsupported. No ids returns a loaded empty snapshot. Changing
 * ids never resets state.
 */
export function useWishlistVotes(itemIds: readonly string[]): UseWishlistVotesReturn {
  const [snapshot, setSnapshot] = useState<VotesSnapshot>({
    counts: {},
    myVotes: new Set(),
    loaded: false,
  });

  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failedVote, setFailedVote] = useState<string | null>(null);

  const idsKey = itemIds.join(',');
  const inFlight = useRef<Set<string>>(new Set());
  const snapshotRef = useRef(snapshot);

  // `toggle` is stable, so it reads votes through this ref.
  // A layout effect, so a fast Try again reads the undone vote.
  useLayoutEffect(() => {
    snapshotRef.current = snapshot;
  });

  useEffect(() => {
    if (!idsKey) return;
    const anonId = getAnonId();
    const controller = new AbortController();

    fetchVotes(idsKey.split(','), anonId, controller.signal)
      .then((read) => {
        setSnapshot(read);
        setLoadFailed(false);
      })
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        console.error('votes: could not load vote counts', err);
        setLoadFailed(true);
      });

    return () => controller.abort();
  }, [idsKey, attempt]);

  const reload = useCallback(() => {
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  // `toggle` mutates `snapshot`, returned only with ids. Safe: empty ids render no controls to call
  // it.
  const toggle = useCallback(async (itemId: string) => {
    if (inFlight.current.has(itemId)) return;
    inFlight.current.add(itemId);
    setFailedVote(null);

    const anonId = getAnonId();
    const wasVoted = snapshotRef.current.myVotes.has(itemId);
    const nextVote: 0 | 1 = wasVoted ? 0 : 1;
    const delta = wasVoted ? -1 : 1;

    setSnapshot((s) => {
      const nextMy = new Set(s.myVotes);
      if (wasVoted) nextMy.delete(itemId);
      else nextMy.add(itemId);
      const nextCounts = { ...s.counts };
      nextCounts[itemId] = Math.max(0, (nextCounts[itemId] ?? 0) + delta);
      return { ...s, myVotes: nextMy, counts: nextCounts };
    });

    const result = await request(VoteDocument, { itemId, anonId, vote: nextVote });
    inFlight.current.delete(itemId);
    if (result.ok) {
      const { count } = result.data.vote;
      setSnapshot((s) => ({ ...s, counts: { ...s.counts, [itemId]: count } }));
      return;
    }
    // Refused or lost: take the optimistic change back, and say so.
    setFailedVote(itemId);
    setSnapshot((s) => {
      const revMy = new Set(s.myVotes);
      if (wasVoted) revMy.add(itemId);
      else revMy.delete(itemId);
      const revCounts = { ...s.counts };
      revCounts[itemId] = Math.max(0, (revCounts[itemId] ?? 0) - delta);
      return { ...s, myVotes: revMy, counts: revCounts };
    });
  }, []);

  const retryVote = useCallback(() => {
    if (failedVote !== null) void toggle(failedVote);
  }, [failedVote, toggle]);

  const dismissVote = useCallback(() => setFailedVote(null), []);

  return { dismissVote, ...(idsKey ? snapshot : EMPTY_SNAPSHOT), toggle, loadFailed, reload, failedVote, retryVote };
}
