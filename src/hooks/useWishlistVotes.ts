import { useCallback, useEffect, useRef, useState } from 'react';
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
 * `WISHLIST_IDS`): changing sets is unsupported. No ids returns a loaded empty snapshot; state is
 * only replaced by a completed fetch.
 */
export function useWishlistVotes(itemIds: readonly string[]): UseWishlistVotesReturn {
  const [snapshot, setSnapshot] = useState<VotesSnapshot>({
    counts: {},
    myVotes: new Set(),
    loaded: false,
  });

  const idsKey = itemIds.join(',');
  const inFlight = useRef<Set<string>>(new Set());
  const snapshotRef = useRef(snapshot);

  // Keep the ref pointing at the latest committed snapshot so `toggle` (a stable
  // callback) always reads current vote state. Ref writes belong in an effect,
  // not the render body (react-hooks/refs).
  useEffect(() => {
    snapshotRef.current = snapshot;
  });

  useEffect(() => {
    if (!idsKey) return;
    const anonId = getAnonId();
    const controller = new AbortController();

    fetchVotes(idsKey.split(','), anonId, controller.signal)
      .then(setSnapshot)
      .catch((err: Error) => {
        if (controller.signal.aborted) return;
        console.error('votes: could not load vote counts', err);
        setSnapshot((s) => ({ ...s, loaded: true }));
      });

    return () => controller.abort();
  }, [idsKey]);

  // `toggle` mutates `snapshot`, returned only with ids. Safe: empty ids render no controls to call
  // it.
  const toggle = useCallback(async (itemId: string) => {
    if (inFlight.current.has(itemId)) return;
    inFlight.current.add(itemId);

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
    // Refused or lost: take the optimistic change back.
    setSnapshot((s) => {
      const revMy = new Set(s.myVotes);
      if (wasVoted) revMy.add(itemId);
      else revMy.delete(itemId);
      const revCounts = { ...s.counts };
      revCounts[itemId] = Math.max(0, (revCounts[itemId] ?? 0) - delta);
      return { ...s, myVotes: revMy, counts: revCounts };
    });
  }, []);

  return { ...(idsKey ? snapshot : EMPTY_SNAPSHOT), toggle };
}
