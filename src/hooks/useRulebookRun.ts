// A rulebook search's run (#456): loaded, polled while it works, then approved or turned down.
import { useEffect, useState } from 'react';
import {
  approveRulebook,
  loadReview,
  loadRun,
  startRun,
  type FillInRun,
  type RulebookReview,
} from '../client/fillInApi';
import type { EditTarget } from '../utils/editTarget';

/** How long a running search waits before the sheet asks the site how it is getting on. */
const RUN_LOOK_MS = 10_000;

/** What the Find row knows of a run it couldn't read. */
const NO_RUN: FillInRun = { available: true, state: 'none', jobs: [], url: null };

export function useRulebookRun(target: EditTarget, onPublished: (() => void) | undefined) {
  const [run, setRun] = useState<FillInRun | null>(null);
  const [review, setReview] = useState<RulebookReview | null | undefined>(undefined);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState(false);

  // The run is read when the sheet opens, and again every RUN_LOOK_MS while one is working.
  useEffect(() => {
    const abort = new AbortController();
    void loadRun(target.id, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setRun(result.data);
      else {
        setRun((was) => was ?? NO_RUN);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [target.id]);

  // Runs take minutes and end server-side, so poll and show results without reopening.
  const [looks, setLooks] = useState(0);
  const running = run?.state === 'running';
  useEffect(() => {
    if (!running) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void loadRun(target.id, abort.signal).then((result) => {
        if (abort.signal.aborted) return;
        if (result.ok) {
          setRun(result.data);
          if (result.data.jobs.some((j) => j.name === 'publish' && j.state === 'succeeded')) onPublished?.();
        }
        setLooks((n) => n + 1);
      });
    }, RUN_LOOK_MS);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [running, looks, target.id, onPublished]);

  const previewed = run?.state === 'succeeded' && run.jobs.some((j) => j.name === 'preview' && j.state === 'succeeded');
  useEffect(() => {
    if (!previewed || review !== undefined) return;
    const abort = new AbortController();
    void loadReview(target.id, abort.signal).then((result) => {
      if (abort.signal.aborted) return;
      if (result.ok) setReview(result.data);
      else {
        setReview(null);
        setError(result.error);
      }
    });
    return () => abort.abort();
  }, [target.id, previewed, review]);

  const going = busy || run?.state === 'running';
  const find = async () => {
    setBusy(true);
    setError(null);
    const result = await startRun(target.id);
    setBusy(false);
    if (result.ok) {
      setApproved(false);
      setRun(result.data);
      setReview(undefined);
    } else setError(result.error);
  };

  const settle = async (decide: typeof approveRulebook, hash: string, publishing: boolean) => {
    setBusy(true);
    setError(null);
    const result = await decide(target.id, hash);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      if (result.code === 'REVIEW_GONE') setReview(undefined);
      return;
    }
    setRun(result.data);
    setReview(null);
    setReviewing(false);
    setApproved(publishing);
  };

  return { run, review, reviewing, setReviewing, busy, error, approved, going, find, settle };
}
