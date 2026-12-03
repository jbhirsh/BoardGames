/**
 * The table timer's state, pure (#422): idle, running, paused or done, and
 * what each does to it. Running holds the moment it ends (`endsAt`, in
 * milliseconds since 1970), never a count, so a locked screen or a throttled
 * tab can't make it drift: the time left is always `endsAt - now`, with
 * `now` passed in (the page's clock, a test's fake one). A turn is `length`
 * seconds; paused keeps what was left so Resume carries on from it.
 *
 * `readTimer` is for what localStorage hands back after a reload: anything
 * that isn't a timer in this shape is dropped, so a stale or edited value
 * can never put the page in a state the code can't produce.
 */
export type TimerState =
  | { status: 'idle'; length: number }
  | { status: 'running'; length: number; endsAt: number }
  | { status: 'paused'; length: number; leftMs: number }
  | { status: 'done'; length: number };

/** The shortest and longest turn, in seconds. */
export const MIN_LENGTH = 5;
export const MAX_LENGTH = 600;
/** The step the settings use for a turn's length, in seconds. */
export const LENGTH_STEP = 5;

/** A length kept inside the shortest and longest turn, on the step. */
export function clampLength(seconds: number): number {
  const stepped = Math.round(seconds / LENGTH_STEP) * LENGTH_STEP;
  return Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, stepped));
}

export const idle = (length: number): TimerState => ({ status: 'idle', length: clampLength(length) });

/** Start from the top, or resume from a pause. A running or done timer is returned as it is. */
export function start(timer: TimerState, now: number): TimerState {
  if (timer.status === 'idle') return { status: 'running', length: timer.length, endsAt: now + timer.length * 1000 };
  if (timer.status === 'paused') return { status: 'running', length: timer.length, endsAt: now + timer.leftMs };
  return timer;
}

/** Stop the clock where it is. Anything but a running timer is returned as it is. */
export function pause(timer: TimerState, now: number): TimerState {
  if (timer.status !== 'running') return timer;
  return { status: 'paused', length: timer.length, leftMs: Math.max(0, timer.endsAt - now) };
}

/** Back to the full length, not running. */
export const reset = (timer: TimerState): TimerState => idle(timer.length);

/** A running timer whose end has come is done; every other state, and a timer still running, is returned as it is. */
export function tick(timer: TimerState, now: number): TimerState {
  if (timer.status === 'running' && now >= timer.endsAt) return { status: 'done', length: timer.length };
  return timer;
}

/** Milliseconds left: the full length when idle, what was left when paused, none when done. Never below 0 or above the length. */
export function leftMs(timer: TimerState, now: number): number {
  const full = timer.length * 1000;
  switch (timer.status) {
    case 'idle':
      return full;
    case 'paused':
      return Math.min(full, timer.leftMs);
    case 'running':
      return Math.min(full, Math.max(0, timer.endsAt - now));
    case 'done':
      return 0;
  }
}

/** Whole seconds left, rounded up, so the display reads 0:00 only when time is up. */
export const secondsLeft = (timer: TimerState, now: number): number => Math.ceil(leftMs(timer, now) / 1000);

/** The share of the turn left, 0 to 1, for the dial. */
export const fractionLeft = (timer: TimerState, now: number): number =>
  timer.length === 0 ? 0 : leftMs(timer, now) / (timer.length * 1000);

/** Seconds as the dial shows them: `1:05`, `0:42`. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Whether a screen reader is told the time at this many seconds left: every
 * 15 seconds, then at 10, 5, 4, 3, 2 and 1.
 */
export function announces(seconds: number): boolean {
  if (seconds <= 0) return false;
  return seconds <= 5 || seconds === 10 || seconds % 15 === 0;
}

/** What a stored value is, as a timer; null for anything that isn't one. */
export function readTimer(stored: unknown): TimerState | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { status, length, endsAt, leftMs: left } = stored as Record<string, unknown>;
  if (typeof length !== 'number' || !Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH)
    return null;
  if (status === 'idle' || status === 'done') return { status, length };
  if (status === 'running' && typeof endsAt === 'number' && Number.isFinite(endsAt)) return { status, length, endsAt };
  if (status === 'paused' && typeof left === 'number' && Number.isFinite(left) && left >= 0 && left <= length * 1000)
    return { status, length, leftMs: left };
  return null;
}
