import { useEffect, useState } from 'react';
import { loadLastPlays, type LastPlay } from '../client/playsApi';
import { usePlayLog } from '../context/usePlayLog';

/**
 * When game `gameId` was last played and how often (#627), for its pop-up's
 * line: asked when the pop-up opens, and again each time the play log's
 * queue moves (a play logged from the pop-up has gone). Null for a game with
 * no plays, until the answer comes, when it doesn't, and for `gameId` null
 * (anyone but the owner, who asks nothing).
 */
export function useLastPlay(gameId: string | null): LastPlay | null {
  const { waiting } = usePlayLog();
  const [last, setLast] = useState<{ gameId: string; play: LastPlay | null } | null>(null);
  useEffect(() => {
    if (gameId === null) return;
    const abort = new AbortController();
    void loadLastPlays(abort.signal).then((result) => {
      if (!abort.signal.aborted && result.ok) setLast({ gameId, play: result.data.get(gameId) ?? null });
    });
    return () => abort.abort();
  }, [gameId, waiting]);
  return gameId !== null && last?.gameId === gameId ? last.play : null;
}
