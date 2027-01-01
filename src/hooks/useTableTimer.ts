import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

/** How long after ending a saved turn still shows Time's up. */
const STALE_MS = 5 * 60 * 1000;

/**
 * A saved timer on open: long-ended, hand-edited overlong, or finished turns come back idle;
 * just-ended (slept phone) shows Time's up.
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

/** What's saved: the timer, and the card's turn length it was set up from. */
type Saved = TimerState & { from?: number };

function readSaved(stored: unknown): Saved | null {
  const timer = readFresh(stored);
  if (!timer) return null;
  const { from } = stored as { from?: unknown };
  return typeof from === 'number' ? { ...timer, from } : timer;
}

/**
 * The table timer's state (#422), kept in localStorage (`storageKey`). Running, it re-reads the
 * clock often and on return. `onEnd` fires once at zero. A card's new `length` applies between
 * turns. A null key keeps nothing.
 */
export function useTableTimer(storageKey: string | null, length: number, onEnd: () => void) {
  const card = clampLength(length);
  const [saved, setSaved] = useSavedState<Saved>(storageKey, { ...idle(card), from: card }, readSaved);
  const timer = useMemo<Saved>(
    () => (saved.status === 'idle' && saved.from !== card ? { ...idle(card), from: card } : saved),
    [saved, card],
  );
  const { from } = timer;
  const setTimer = useCallback((next: TimerState) => setSaved({ ...next, from }), [from, setSaved]);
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
    // A turn that ended while the page was shut ends nothing here.
    wasRunning.current = status === 'running' && endsAt > Date.now();
  }, [status, endsAt]);

  const start = useCallback(() => {
    const at = Date.now();
    setNow(at);
    setTimer(startTimer(timer, at));
  }, [timer, setTimer]);
  const pause = useCallback(() => setTimer(pauseTimer(timer, Date.now())), [timer, setTimer]);
  const reset = useCallback(() => setTimer(resetTimer(timer)), [timer, setTimer]);
  const setLength = useCallback(
    (seconds: number) => setSaved({ ...idle(clampLength(seconds)), from: card }),
    [card, setSaved],
  );

  return { timer, now, start, pause, reset, setLength };
}
