/**
 * The motion of Pick for us's spins.
 * It covers their length, the wheel's position, flick and brake, and the spotlight's hops.
 * Pure: the random source and the time are passed in.
 *
 * The wheel's positions count lines down the drum, and its times are ms since the spin began.
 */

/** A spin takes 8 to 20 seconds to its result card, leaving room for a late timer under 20. */
export const SPIN_MIN_MS = 8000;
export const SPIN_MAX_MS = 19_900;

export const spinMs = (random: () => number): number => SPIN_MIN_MS + random() * (SPIN_MAX_MS - SPIN_MIN_MS);

/** How many lines the drum holds: those in front, and one more each side. */
export const FACES = 11;
/** A button spin winds back this many lines first, for this long. */
export const PULL_MS = 250;
const PULL_LINES = 0.35;
/** After rolling, it settles back from just past its place, then rests before the result. */
export const SETTLE_MS = 450;
export const REST_MS = 550;
const OVER = 0.3;
/** Lines a second: the button's start, the slowest flick that spins, and the limits a flick starts it at. */
const PUSH = 15;
const FLICK_MIN = 2.5;
const SLOW = 8;
const FAST = 22;
/** The fewest lines a roll goes. */
const FEWEST = 7;
/** How long a stopped wheel aims to take to roll out, the least it takes, and the least Stop saves. */
const BRAKE_MS = 3000;
const BRAKE_LEAST_MS = 1500;
const BRAKE_SAVES_MS = 500;

export const wrap = (n: number, m: number): number => ((n % m) + m) % m;

/** Fast at first, then slowing: 0 to 1 as `u` goes 0 to 1. */
export const easeOut = (u: number): number => 1 - (1 - u) ** 3;

/** One roll of the wheel. */
export interface Spin {
  /** When the roll starts: after the pull back, or once braked. */
  at: number;
  /** How long it rolls. */
  ms: number;
  /** Where the roll starts from. */
  from: number;
  /** The place it comes to rest, and which way it got there (down is 1). */
  target: number;
  dir: 1 | -1;
  /** It winds back first. */
  pull: boolean;
}

/** A wheel's lines: how many, and which one is to win. */
export interface Aim {
  winner: number;
  count: number;
}

/** A roll off at `velocity` lines a second that comes to rest, on the winner, `ms` after `at`. */
function roll(from: number, velocity: number, at: number, ms: number, { winner, count }: Aim): Spin {
  const dir = velocity < 0 ? -1 : 1;
  const start = Math.round(from);
  let target = Math.round(from + (velocity * ms) / 3000);
  target = start + dir * Math.max(FEWEST, dir * (target - start));
  // A short list keeps its order, so it rolls on to where the winner comes round.
  if (count < 2 * FACES) while (wrap(target, count) !== winner) target += dir;
  return { at, ms, from, target, dir, pull: false };
}

/** A spin from rest at `from` that shows its result `total` ms on: flicked at `velocity`, or by the button. */
export function planSpin(from: number, total: number, aim: Aim, velocity?: number): Spin {
  if (velocity !== undefined) return roll(from, velocity, 0, total - SETTLE_MS - REST_MS, aim);
  const ms = total - PULL_MS - SETTLE_MS - REST_MS;
  return { ...roll(from - PULL_LINES, PUSH, PULL_MS, ms, aim), pull: true };
}

/** When the result shows. */
export const spinEnd = ({ at, ms }: Spin): number => at + ms + SETTLE_MS + REST_MS;

/** Where the wheel is `t` ms into a spin, how fast (lines a second), and whether it's past rolling. */
export function spinAt({ at, ms, from, target, dir, pull }: Spin, t: number) {
  if (pull && t < at) {
    const u = Math.max(0, t) / at;
    return { p: from + PULL_LINES * (1 - Math.sin((u * Math.PI) / 2)), speed: 0, settled: false };
  }
  const end = target + dir * OVER;
  const u = Math.max(0, (t - at) / ms);
  if (u < 1) {
    const speed = Math.abs((3 * (end - from)) / ms) * (1 - u) ** 2 * 1000;
    return { p: from + (end - from) * easeOut(u), speed, settled: false };
  }
  const back = Math.min(1, (t - at - ms) / SETTLE_MS);
  return { p: target + dir * OVER * (1 - back) ** 2 * Math.cos(back * Math.PI * 1.5), speed: 0, settled: true };
}

/**
 * The spin stopped at `t`, or null. It keeps its speed and lands sooner.
 * A list shorter than the drum lands only where the winner comes round.
 */
export function brake(
  spin: Spin,
  t: number,
  { winner, count }: Aim,
  allows: (target: number) => boolean = () => true,
): Spin | null {
  const pull = spin.pull && t < spin.at;
  const at = pull ? spin.at : t;
  const { p, speed } = spinAt(spin, at);
  const latest = spin.at + spin.ms - BRAKE_SAVES_MS - at;
  let best: Spin | null = null;
  for (let target = Math.round(p); (spin.target - target) * spin.dir > 0; target += spin.dir) {
    // An ease-out cubic starts at three times its distance over its time.
    const ms = ((3 * (spin.dir * (target - p) + OVER)) / speed) * 1000;
    if (ms > latest) break;
    if (ms < BRAKE_LEAST_MS || (count < FACES && wrap(target, count) !== winner) || !allows(target)) continue;
    if (best && Math.abs(ms - BRAKE_MS) >= Math.abs(best.ms - BRAKE_MS)) break;
    best = { ...spin, at, ms, from: pull ? spin.from : p, target, pull };
  }
  return best;
}

/** A pointer's time and height. */
export type Touch = readonly [at: number, y: number];

/**
 * The finger's speed over its last tenth of a second, at `end`.
 * In lines of `row` px a second, down positive.
 */
export function flickSpeed(trail: readonly Touch[], [at, y]: Touch, row: number): number {
  const [from, fromY] = trail.find(([t]) => at - t < 100) ?? [at, y];
  return ((y - fromY) / row / Math.max(16, at - from)) * 1000;
}

/** The speed a flick starts the wheel at, or null for a drag too slow to spin it. */
export function flickStart(speed: number): number | null {
  if (Math.abs(speed) <= FLICK_MIN) return null;
  return Math.sign(speed) * Math.min(FAST, Math.max(SLOW, Math.abs(speed)));
}

/**
 * What each place on the drum shows, fixed once seen.
 * The winner is where aimed, and not in view twice if there are lines enough.
 */
export function drumLines<T>(lines: readonly T[]) {
  // A place 90 degrees round or more, four and a half lines off, is out of sight.
  const inView = (place: number, from: number) => Math.abs(place - from) < 4.5;
  const seen = new Map<number, T>();
  let aimed: { target: number; winner: number } | null = null;
  return {
    /**
     * Whether a roll from `from` may rest at `target`.
     * No line in sight may change, and the winner can't show twice.
     */
    allows(from: number, target: number, winner: number): boolean {
      const line = lines[winner];
      for (const [place, shown] of seen) {
        if (!inView(place, from)) continue;
        if (place === target) {
          if (shown !== line) return false;
        } else if (lines.length >= FACES && shown === line && Math.abs(place - target) < FACES - 2) return false;
      }
      return true;
    },
    /** A roll from around `from` to `target`: places out of view may show something else now. */
    aim(from: number, target: number, winner: number): void {
      aimed = { target, winner };
      for (const place of seen.keys()) if (!inView(place, from)) seen.delete(place);
      // With less motion the winner simply takes the place in front.
      seen.delete(target);
    },
    at(place: number): T {
      let line = seen.get(place);
      if (line === undefined) {
        let i = wrap(place, lines.length);
        if (aimed) {
          const { target, winner } = aimed;
          if (place === target) i = winner;
          else if (lines.length >= FACES && i === winner && Math.abs(place - target) < FACES)
            i = wrap(target, lines.length);
        }
        line = present(lines[i]);
        seen.set(place, line);
      }
      return line;
    },
  };
}

/** The most games the spotlight shows. */
export const SPOTS = 15;
/** When the light first moves, and how long it rests on the winner before the result. */
export const FIRST_HOP_MS = 250;
export const LIT_MS = 900;
/** The gaps of a stopped spotlight's last five hops. */
const BRAKE_GAPS = [140, 210, 280, 350, 420];

/** The light moving to `tile`, `at` ms into the spin. */
export interface Hop {
  at: number;
  tile: number;
}

/** A tile for each time, ending on `winner`, none the same as the one after it. */
function lightAt(times: readonly number[], winner: number, count: number, random: () => number): Hop[] {
  let next = winner;
  const hops: Hop[] = [{ at: present(times.at(-1)), tile: winner }];
  for (let i = times.length - 2; i >= 0; i--) {
    if (count > 1) next = (next + 1 + Math.floor(random() * (count - 1))) % count;
    hops.unshift({ at: present(times[i]), tile: next });
  }
  return hops;
}

/** The spotlight's hops, slowing to rest on `winner` so the result shows `total` ms on. */
export function planHops(total: number, count: number, winner: number, random: () => number): Hop[] {
  const end = total - LIT_MS;
  const gaps: number[] = [];
  for (let t = FIRST_HOP_MS; t < end; t += present(gaps.at(-1)))
    gaps.push(85 + 620 * ((t - FIRST_HOP_MS) / (end - FIRST_HOP_MS)) ** 3);
  // Stretched or shrunk to end on time exactly.
  const scale = (end - FIRST_HOP_MS) / gaps.reduce((sum, gap) => sum + gap, 0);
  const times = [FIRST_HOP_MS];
  for (const gap of gaps) times.push(present(times.at(-1)) + gap * scale);
  times[times.length - 1] = end;
  return lightAt(times, winner, count, random);
}

/** The hops, stopped `t` ms in: five more, slowing, unless it ends sooner than that anyway. */
export function brakeHops(hops: readonly Hop[], t: number, count: number, random: () => number): readonly Hop[] {
  const last = present(hops.at(-1));
  const times: number[] = [];
  for (const gap of BRAKE_GAPS) times.push((times.at(-1) ?? t) + gap);
  if (present(times.at(-1)) >= last.at) return hops;
  return [...hops.filter((hop) => hop.at <= t), ...lightAt(times, last.tile, count, random)];
}
import { present } from '../../shared/must';
