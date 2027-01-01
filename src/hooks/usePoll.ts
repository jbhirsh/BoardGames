import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAnonId } from '../client/anonId';
import { addPollGame, fetchPoll, sendBallot, type PollData } from '../client/pollApi';
import { useOnline } from './useOnline';
import { toggled } from '../utils/poll';

/** Where the poll page stands: asking, loaded, closed or a wrong link, or unable to ask. */
export type PollStatus = 'loading' | 'ready' | 'closed' | 'offline' | 'error';

/** This browser's ballot as the page shows it. */
export interface Ballot {
  name: string;
  picks: string[];
  /** The character it shows as while names are masked. */
  alias?: string | null;
}

/**
 * A game night poll (#291): refetches when visible (no timer). Ticks show at once, sent as whole
 * ballots, latest winning; stale reads are dropped. Failed writes revert with `retry`. Same-browser
 * tabs overwrite each other: accepted.
 */
export function usePoll(pollId: string) {
  const voterId = useMemo(() => getAnonId(), []);
  const online = useOnline();
  const [poll, setPoll] = useState<PollData | null>(null);
  const [status, setStatus] = useState<PollStatus>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<Ballot | null>(null);
  const [failed, setFailed] = useState<Ballot | null>(null);
  const [known, setKnown] = useState<string | null>(null);
  const writes = useRef(0);
  /** Counts each write's start and end: a read that began under another count is out of date. */
  const version = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());

  /** Takes an answer to a read: the poll, or why there is none. */
  const apply = useCallback((result: Awaited<ReturnType<typeof fetchPoll>>) => {
    if (result.ok) {
      setPoll(result.data);
      setStatus('ready');
      setMessage(null);
    } else if (result.code === 'NOT_FOUND') {
      setStatus('closed');
    } else {
      // No code: the request never got an answer. Keep a poll already on screen.
      setMessage(result.error);
      setStatus((was) => (was === 'ready' ? was : navigator.onLine ? 'error' : 'offline'));
    }
  }, []);

  /** Asks for the poll, and takes the answer unless a write has begun or ended since. */
  const read = useCallback(() => {
    const asked = version.current;
    return fetchPoll(pollId, voterId).then((result) => {
      if (version.current === asked) apply(result);
    });
  }, [pollId, voterId, apply]);

  useEffect(() => {
    void read();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && writes.current === 0) void read();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [read]);

  /** Sends `ballot`, behind any write already going out; the result of the last one standing is what shows. */
  const write = useCallback(
    (ballot: Ballot) => {
      writes.current += 1;
      version.current += 1;
      setKnown(ballot.name);
      setPending(ballot);
      chain.current = chain.current.then(async () => {
        const result = await sendBallot(pollId, voterId, ballot.name, ballot.picks);
        writes.current -= 1;
        version.current += 1;
        if (result.ok) {
          setFailed(null);
          if (writes.current === 0) {
            setPoll(result.data);
            setPending(null);
          }
        } else if (result.code === 'NOT_FOUND') {
          setStatus('closed');
          setPending(null);
        } else {
          setMessage(result.error);
          setFailed(ballot);
          if (writes.current === 0) {
            // Back to the ballot as the server has it, which an earlier write may have changed.
            setPending(null);
            void read();
          }
        }
      });
    },
    [pollId, voterId, read],
  );

  /** The shown ballot: pending write, server's, or name alone after the last untick. */
  const mine = useMemo<Ballot | null>(
    () =>
      // A tick not yet answered keeps the character the last answer gave.
      (pending && { ...pending, alias: poll?.mine?.alias }) ??
      poll?.mine ??
      (known === null ? null : { name: known, picks: [] }),
    [pending, poll, known],
  );

  /** Ticks or unticks a game; `name` is the first name for a first tick, "" for an anonymous one. */
  const toggle = useCallback(
    (key: string, name?: string) => {
      const who = mine?.name ?? name;
      if (who === undefined) return;
      write({ name: who, picks: toggled(mine?.picks ?? [], key) });
    },
    [mine, write],
  );

  /** Changes the first name on the ballot, keeping its ticks. */
  const rename = useCallback(
    (name: string) => {
      if (!mine) return;
      if (mine.picks.length === 0) setKnown(name);
      else write({ name, picks: mine.picks });
    },
    [mine, write],
  );

  // Each Try again clears the failure first, so that the page shows it is at work.
  const retry = useCallback(() => {
    if (!failed) return;
    setFailed(null);
    setMessage(null);
    write(failed);
  }, [failed, write]);

  const reload = useCallback(() => {
    setStatus((was) => (was === 'ready' ? was : 'loading'));
    return read();
  }, [read]);

  /**
   * Adds a found game under a first name; answers an error message, or null. It takes its turn in
   * the writes. So its answer, a tick's or a read's never overwrites a newer one.
   */
  const addGame = useCallback(
    (bggId: number, name: string): Promise<string | null> => {
      writes.current += 1;
      version.current += 1;
      const added = chain.current.then(async () => {
        const result = await addPollGame(pollId, voterId, name, bggId);
        writes.current -= 1;
        version.current += 1;
        if (!result.ok) {
          // A tick ahead of this may have failed, its ballot still showing. Or it went through, unread. With none
          // still to go out, read what the server has.
          if (writes.current === 0) {
            setPending(null);
            void read();
          }
          return result.error;
        }
        setPoll(result.data);
        // With no tick still to go out, the answer holds every one.
        if (writes.current === 0) setPending(null);
        return null;
      });
      chain.current = added.then(() => {});
      return added;
    },
    [pollId, voterId, read],
  );

  return {
    poll,
    status: status === 'loading' || status === 'ready' ? status : !online && status === 'error' ? 'offline' : status,
    message,
    mine,
    /** A tick that didn't go through, undone: its message is in `message`. */
    failed: failed !== null,
    toggle,
    rename,
    retry,
    addGame,
    reload,
  };
}
