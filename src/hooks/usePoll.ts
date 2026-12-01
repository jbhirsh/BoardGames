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
}

/**
 * A game night poll's state (#291): loads it for this browser's id, asks again
 * whenever the tab becomes visible (no timer), and keeps the voter's ticks.
 *
 * A tick shows at once and goes out as the voter's whole ballot, one write at
 * a time, the latest state winning, and a refetch never overwrites the picks
 * while a write is pending: a read that started before a write began or ended
 * is dropped, as the write's answer is the newer. A write that fails puts the
 * ballot back as the server has it (asked again) and says so, with `retry`
 * for the person's own tap, never a timed one; a later write that goes
 * through clears the notice. The voter's name is kept once given, so
 * unticking the last game (which withdraws the ballot) doesn't ask it again.
 * Two tabs of one browser overwrite each other's ticks, the latest winning:
 * accepted.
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

  /** The ballot as the page shows it: the one being written, the server's, or, after the last tick was taken back, the name alone. */
  const mine = useMemo<Ballot | null>(
    () => pending ?? poll?.mine ?? (known ? { name: known, picks: [] } : null),
    [pending, poll, known],
  );

  /** Ticks or unticks a game; `name` is the first name for a first tick. */
  const toggle = useCallback(
    (key: string, name?: string) => {
      const who = mine?.name ?? name;
      if (!who) return;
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

  const retry = useCallback(() => {
    if (failed) write(failed);
  }, [failed, write]);

  /** Adds a found game under a first name; answers an error message, or null. */
  const addGame = useCallback(
    async (bggId: number, name: string): Promise<string | null> => {
      const result = await addPollGame(pollId, voterId, name, bggId);
      if (!result.ok) return result.error;
      setPoll(result.data);
      return null;
    },
    [pollId, voterId],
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
    reload: read,
  };
}
