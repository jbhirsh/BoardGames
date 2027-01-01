import { useCallback, useEffect, useState } from 'react';
import { loadCampaignStart, startCampaign } from '../client/playsApi';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';

/** Each use that is mounted, told when one of them starts the campaign over. */
const listeners = new Set<(startedAt: number) => void>();

/**
 * When the owner last started the Hogwarts Battle campaign over: undefined until answered, null if never. `startOver`
 * starts it again, and answers whether it did. Asks for nothing unless `admin`.
 */
export function useCampaignStart(admin: boolean) {
  const [startedAt, setStartedAt] = useState<number | null>();
  const [error, setError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  // A fresh object at each Try again, which the effect asks again for.
  const [asks, setAsks] = useState({});
  const retry = useCallback(() => setAsks({}), []);

  useEffect(() => {
    listeners.add(setStartedAt);
    return () => {
      listeners.delete(setStartedAt);
    };
  }, []);

  useEffect(() => {
    if (!admin) return;
    const abort = new AbortController();
    void loadCampaignStart(CAMPAIGN_GAME, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) {
        setStartedAt(result.data);
        setError(null);
      } else setError(result.error);
    });
    return () => abort.abort();
  }, [admin, asks]);

  const startOver = useCallback(async () => {
    setStartError(null);
    const result = await startCampaign(CAMPAIGN_GAME);
    if (result.ok) for (const told of listeners) told(result.data);
    else setStartError(result.error);
    return result.ok;
  }, []);

  return { startedAt, error, retry, startOver, startError };
}
