import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampLength,
  idle,
  pause as pauseTimer,
  readTimer,
  reset as resetTimer,
  start as startTimer,
  tick,
  type TimerState,
} from '../utils/tableTimer';
import { useSavedState } from './useSavedState';

/** How long after its end a saved turn still shows Time's up on opening: a turn left a day ago is not one. */
const STALE_MS = 5 * 60 * 1000;

/**
 * A saved timer for opening the page: a running turn that ended long ago, or
 * ends further off than its length (a stored value edited by hand), and a
 * finished turn, all come back idle; one that ended a moment ago still shows
 * Time's up (a phone that slept through the end).
 */
function readFresh(stored: unknown): TimerState | null {
  const timer = readTimer(stored);
  if (!timer) return null;
  if (timer.status === 'done') return idle(timer.length);
  if (timer.status !== 'running') return timer;
  const now = Date.now();
  if (timer.endsAt < now - STALE_MS || timer.endsAt > now + timer.length * 1000) return idle(timer.length);
  return timer;
}

/**
 * The table timer's state for a component (#422): the pure state machine in
 * utils/tableTimer, kept in localStorage under `storageKey` (so a reload or
 * a phone that slept comes back to the same time), with the page's clock
 * read four times a second while it runs and again the moment the page
 * comes back, so a hidden tab shows "Time's up" at once. `onEnd` runs once,
 * when a running timer reaches zero here (not for one that had already
 * ended before the page opened).
 */
export function useTableTimer(storageKey: string, length: number, onEnd: () => void) {
  const [timer, setTimer] = useSavedState<TimerState>(storageKey, idle(length), readFresh);
  const [now, setNow] = useState(() => Date.now());
  const endRef = useRef(onEnd);
  useEffect(() => {
    endRef.current = onEnd;
  });
  // A turn already running or over when the page opens is not one that ends here.
  const wasRunning = useRef(false);

  const running = timer.status === 'running';
  useEffect(() => {
    if (!running) return;
    const update = () => setNow(Date.now());
    update();
    const id = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', update);
    };
  }, [running]);

  // Running turns to done when the clock passes the end time.
  useEffect(() => {
    if (timer.status !== 'running') return;
    const next = tick(timer, now);
    if (next !== timer) setTimer(next);
  }, [timer, now, setTimer]);

  const status = timer.status;
  const endsAt = timer.status === 'running' ? timer.endsAt : 0;
  useEffect(() => {
    if (wasRunning.current && status === 'done') endRef.current();
    // Running with its end already past (a turn that ended while the page was shut) ends nothing here.
    wasRunning.current = status === 'running' && endsAt > Date.now();
  }, [status, endsAt]);

  const start = useCallback(() => {
    const at = Date.now();
    setNow(at);
    setTimer(startTimer(timer, at));
  }, [timer, setTimer]);
  const pause = useCallback(() => setTimer(pauseTimer(timer, Date.now())), [timer, setTimer]);
  const reset = useCallback(() => setTimer(resetTimer(timer)), [timer, setTimer]);
  const setLength = useCallback((seconds: number) => setTimer(idle(clampLength(seconds))), [setTimer]);

  return { timer, now, start, pause, reset, setLength };
}
