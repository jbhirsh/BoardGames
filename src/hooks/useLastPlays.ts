import { useEffect, useMemo, useState } from 'react';
import { loadLastPlays } from '../client/playsApi';
import { useAuth } from '../context/useAuth';
import { usePlayLog } from '../context/usePlayLog';
import { lastDays } from '../utils/notLately';
import { withPending, type ShownPlay } from '../utils/playLog';

interface LastPlays {
  /** The last day each game was played (utils/notLately.ts), or null while it isn't known. */
  days: ReadonlyMap<string, string> | null;
  /** The log was asked for and didn't come. */
  failed: boolean;
}

/**
 * When the owner last played each game, plays not sent yet included. Asked for each time `open`
 * turns on, keeping the last answer meanwhile. Nobody else asks.
 */
export function useLastPlays(open: boolean): LastPlays {
  const { admin } = useAuth();
  const { pending } = usePlayLog();
  const [plays, setPlays] = useState<ShownPlay[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!admin || !open) return;
    const abort = new AbortController();
    void loadLastPlays(abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setPlays(result.data);
      setFailed(!result.ok);
    });
    return () => abort.abort();
  }, [admin, open]);

  const days = useMemo(() => (admin && plays ? lastDays(withPending(plays, pending)) : null), [admin, plays, pending]);
  return { days, failed: failed && days === null };
}
