import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadPlays } from '../client/playsApi';
import { usePlayLog } from '../context/usePlayLog';
import { withPending, type ShownPlay } from '../utils/playLog';
import type { QueueItem } from '../utils/playQueue';

/** The server's plays as one answer brought them, and the queue as it stood when that answer was asked for. */
interface Answer {
  plays: ShownPlay[];
  pending: readonly QueueItem[];
}

/**
 * The owner's plays (#627), newest first, unsent ones among them (utils/playLog.ts), asked again as
 * the queue moves. Asks for nothing unless `admin`.
 */
export function usePlays(admin: boolean) {
  const { pending } = usePlayLog();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A fresh object at each Try again, which the effect asks again for.
  const [asks, setAsks] = useState({});
  const retry = useCallback(() => setAsks({}), []);

  useEffect(() => {
    if (!admin) return;
    const abort = new AbortController();
    void loadPlays(abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) {
        setAnswer({ plays: result.data, pending });
        setError(null);
      } else setError(result.error);
    });
    return () => abort.abort();
  }, [admin, pending, asks]);

  // Over the answer: items waiting when asked (kept until the next answer), then unsent ones.
  const plays = useMemo(
    () => withPending(answer?.plays ?? [], [...(answer?.pending ?? []), ...pending]),
    [answer, pending],
  );
  return { plays, answered: answer !== null, error, retry };
}
