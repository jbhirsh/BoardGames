// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  brake,
  brakeHops,
  drumLines,
  FIRST_HOP_MS,
  flickSpeed,
  flickStart,
  LIT_MS,
  planHops,
  planSpin,
  PULL_MS,
  REST_MS,
  SETTLE_MS,
  SPIN_MAX_MS,
  SPIN_MIN_MS,
  spinAt,
  spinEnd,
  spinMs,
  wrap,
  type Spin,
} from '../utils/wheel';

const aim = { winner: 3, count: 40 };

describe('how long a spin takes', () => {
  it('is 8 to 20 seconds, by the random number', () => {
    expect(spinMs(() => 0)).toBe(8000);
    expect(spinMs(() => 0.999_999)).toBeLessThan(20_000);
    expect(SPIN_MIN_MS).toBe(8000);
    expect(SPIN_MAX_MS).toBeLessThan(20_000);
  });
});

describe('a spin', () => {
  it('winds back, rolls, settles and shows its result on time, by the button', () => {
    const spin = planSpin(0, 10_000, aim);
    expect(spinEnd(spin)).toBe(10_000);
    expect(spinAt(spin, 0).p).toBeCloseTo(0);
    expect(spinAt(spin, PULL_MS / 2).p).toBeLessThan(0);
    expect(spinAt(spin, PULL_MS).p).toBeCloseTo(-0.35);
    expect(spin.dir).toBe(1);
    expect(spinAt(spin, 1000).speed).toBeGreaterThan(spinAt(spin, 4000).speed);
    // Just past its place as the roll ends, then back.
    const rolled = spinAt(spin, spin.at + spin.ms);
    expect(rolled).toMatchObject({ settled: true, speed: 0 });
    expect(rolled.p).toBeCloseTo(spin.target + 0.3);
    expect(spinAt(spin, spin.at + spin.ms + SETTLE_MS).p).toBeCloseTo(spin.target);
    expect(spinAt(spin, spinEnd(spin)).p).toBeCloseTo(spin.target);
  });

  it('goes the way it was flicked, farther the harder, and takes the same time', () => {
    const soft = planSpin(0, 10_000, aim, 8);
    const hard = planSpin(0, 10_000, aim, 22);
    const up = planSpin(0, 10_000, aim, -22);
    expect([spinEnd(soft), spinEnd(hard), spinEnd(up)]).toEqual([10_000, 10_000, 10_000]);
    expect(soft.ms).toBe(10_000 - SETTLE_MS - REST_MS);
    expect(hard.target).toBeGreaterThan(soft.target);
    expect(up.target).toBe(-hard.target);
    expect(up.dir).toBe(-1);
  });

  it('goes seven lines at the least, and rolls a short list on to its winner', () => {
    expect(planSpin(0, 1100, aim, 8).target).toBe(7);
    for (const velocity of [15, -15]) {
      const spin = planSpin(2, 9000, { winner: 1, count: 3 }, velocity);
      expect(wrap(spin.target, 3)).toBe(1);
    }
  });
});

describe('Stop', () => {
  const spin = planSpin(0, 15_000, aim);
  const speed = (of: Spin, t: number) => spinAt(of, t).speed;

  it('keeps the wheel’s speed, and lands on a nearer place in two to four seconds', () => {
    const braked = brake(spin, 3000, aim)!;
    expect(braked).toMatchObject({ at: 3000, pull: false });
    expect(braked.from).toBeCloseTo(spinAt(spin, 3000).p);
    expect(speed(braked, 3000)).toBeCloseTo(speed(spin, 3000));
    expect(braked.ms).toBeGreaterThan(2000);
    expect(braked.ms).toBeLessThan(4000);
    expect(braked.target).toBeLessThan(spin.target);
    expect(spinEnd(braked)).toBeLessThan(spinEnd(spin));
  });

  it('rolls a short list to a place its winner comes round, no faster', () => {
    const few = { winner: 1, count: 3 };
    const short = planSpin(0, 15_000, few);
    const braked = brake(short, 2000, few)!;
    expect(wrap(braked.target, 3)).toBe(1);
    expect(speed(braked, 2000)).toBeLessThanOrEqual(speed(short, 2000) * 1.1);
  });

  it('leaves a spin near its end alone', () => {
    expect(brake(spin, spin.at + spin.ms - 1500, aim)).toBeNull();
    expect(brake(spin, spinEnd(spin), aim)).toBeNull();
  });

  it('winds back first where it is stopped that early', () => {
    const braked = brake(spin, 100, aim)!;
    expect(braked).toMatchObject({ at: PULL_MS, from: spin.from, pull: true });
    expect(spinAt(braked, 100).p).toBeCloseTo(spinAt(spin, 100).p);
    expect(spinEnd(braked)).toBeLessThan(spinEnd(spin));
  });

  it('takes only a place it is let take, and leaves the spin be where there is none', () => {
    const free = brake(spin, 3000, aim)!;
    const next = brake(spin, 3000, aim, (target) => target !== free.target)!;
    expect(next.target).not.toBe(free.target);
    expect(brake(spin, 3000, aim, () => false)).toBeNull();
  });
});

describe('a flick', () => {
  it('is the finger’s speed over its last tenth of a second, in lines a second', () => {
    const trail = [
      [0, 0],
      [950, 100],
      [980, 160],
    ] as const;
    expect(flickSpeed(trail, [1000, 220], 60)).toBeCloseTo(40);
    expect(flickSpeed([[0, 0]], [500, 300], 60)).toBe(0);
    // Too close together to tell: a frame apart at the least.
    expect(flickSpeed([[1000, 0]], [1000, 16], 16)).toBeCloseTo(62.5);
  });

  it('spins above a drag’s speed, within limits, either way', () => {
    expect([2.5, -2.5, 0].map(flickStart)).toEqual([null, null, null]);
    expect([3, 12, 90, -3, -90].map(flickStart)).toEqual([8, 12, 22, -8, -22]);
  });
});

describe('the drum', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `game ${i}`);

  it('repeats the lines in order, and puts the winner at the place aimed at', () => {
    const drum = drumLines(lines);
    expect([drum.at(0), drum.at(29), drum.at(30), drum.at(-1)]).toEqual(['game 0', 'game 29', 'game 0', 'game 29']);
    drum.aim(0, 67, 5);
    expect(drum.at(67)).toBe('game 5');
    // Not twice in view as it lands: the game that was to be there takes its other place.
    expect(drum.at(65)).toBe('game 7');
    expect(drum.at(35)).toBe('game 5');
  });

  it('won’t land where the winner would be in view twice', () => {
    const drum = drumLines(lines);
    for (let place = -5; place <= 5; place++) drum.at(place);
    // Game 4 stays where it was seen, four places on. Five on is out of view.
    expect(drum.allows(0, 7, 4)).toBe(false);
    expect(drum.allows(0, 13, 4)).toBe(true);
    expect(drum.allows(0, 7, 5)).toBe(true);
    // A place in view lands only on what it already shows.
    expect(drum.allows(0, 4, 4)).toBe(true);
    expect(drum.allows(0, 3, 4)).toBe(false);
  });

  it('keeps what is in view as a spin is aimed, but not the place it lands on', () => {
    const drum = drumLines(lines);
    drum.at(2);
    drum.at(20);
    drum.aim(0, 2, 9);
    expect(drum.at(2)).toBe('game 9');
    drum.aim(0, 20, 11);
    expect(drum.at(2)).toBe('game 9');
    expect(drum.at(20)).toBe('game 11');
  });
});

describe('the spotlight’s hops', () => {
  const zero = () => 0;

  it('slow to rest on the winner, so the result shows on time', () => {
    const hops = planHops(12_000, 15, 4, Math.random);
    expect(hops[0]!.at).toBe(FIRST_HOP_MS);
    expect(hops.at(-1)).toEqual({ at: 12_000 - LIT_MS, tile: 4 });
    const gaps = hops.slice(1).map((hop, i) => hop.at - hops[i]!.at);
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    for (const [i, hop] of hops.slice(1).entries()) expect(hop.tile).not.toBe(hops[i]!.tile);
  });

  it('stay on a lone game', () => {
    expect(new Set(planHops(8000, 1, 0, zero).map((hop) => hop.tile))).toEqual(new Set([0]));
  });

  it('brake to five more, slowing, and end where they would have', () => {
    const hops = planHops(15_000, 15, 4, zero);
    const braked = brakeHops(hops, 3000, 15, zero);
    const tail = braked.filter((hop) => hop.at > 3000);
    expect(tail.map((hop) => hop.at)).toEqual([3140, 3350, 3630, 3980, 4400]);
    expect(tail.at(-1)!.tile).toBe(4);
    expect(braked.slice(0, -5)).toEqual(hops.filter((hop) => hop.at <= 3000));
  });

  it('are left alone near the end', () => {
    const hops = planHops(8000, 15, 4, zero);
    expect(brakeHops(hops, hops.at(-1)!.at - 500, 15, zero)).toBe(hops);
  });
});

// Exact values, so that a change to any sum in the motion shows.
describe('the motion’s sums', () => {
  const spin = planSpin(0, 15_000, aim);

  it('time a spin by the random number, evenly', () => {
    expect(spinMs(() => 0.5)).toBe(13_950);
  });

  it('plan the button’s roll, and a flick’s, which has no wind back', () => {
    expect(spin).toEqual({ at: 250, ms: 13_750, from: -0.35, target: 68, dir: 1, pull: true });
    expect(planSpin(0, 10_000, aim, 8).pull).toBe(false);
    expect(planSpin(0, 10_000, aim, 0).dir).toBe(1);
  });

  it('roll a list of under 22 on to its winner, and no longer one', () => {
    expect(planSpin(0, 1100, { winner: 3, count: 22 }, 8).target).toBe(7);
    expect(planSpin(0, 1100, { winner: 3, count: 21 }, 8).target).toBe(24);
    expect(planSpin(0, 1100, { winner: 1, count: 3 }, -8).target).toBe(-8);
  });

  it('place the wheel through the wind back, the roll and the settle', () => {
    expect(spinAt(spin, PULL_MS / 2)).toMatchObject({ speed: 0, settled: false });
    expect(spinAt(spin, PULL_MS / 2).p).toBeCloseTo(-0.2475, 4);
    const half = spinAt(spin, spin.at + spin.ms / 2);
    expect(half.settled).toBe(false);
    expect(half.p).toBeCloseTo(-0.35 + 68.65 * 0.875, 4);
    expect(half.speed).toBeCloseTo(((3 * 68.65) / 13_750) * 0.25 * 1000, 4);
    expect(spinAt(spin, spin.at + spin.ms + SETTLE_MS / 2).p).toBeCloseTo(
      68 + 0.3 * 0.25 * Math.cos(0.75 * Math.PI),
      4,
    );
  });

  const stopped = (t: number, of: Spin = spin) => {
    const braked = brake(of, t, aim);
    return braked && [braked.target, Math.round(braked.ms), Number(braked.from.toFixed(3)), braked.at, braked.pull];
  };

  it('stop on the place that rolls out nearest to three seconds', () => {
    expect(stopped(0)).toEqual([14, 2934, -0.35, 250, true]);
    expect(stopped(PULL_MS)).toEqual([14, 2934, -0.35, 250, false]);
    expect(stopped(251)).toEqual([14, 2932, -0.335, 251, false]);
    expect(stopped(1000)).toEqual([23, 2917, 10.282, 1000, false]);
    expect(stopped(3000)).toEqual([42, 2863, 33.151, 3000, false]);
    expect(stopped(5000)).toEqual([55, 2922, 49.049, 5000, false]);
    expect(stopped(7000)).toEqual([63, 3136, 59.242, 7000, false]);
    expect(stopped(9000)).toEqual([67, 3485, 64.999, 9000, false]);
    expect(stopped(10_000)).toEqual([67, 1633, 66.61, 10_000, false]);
    for (let t = 11_000; t <= 14_000; t += 500) expect(stopped(t)).toBeNull();
  });

  it('stop a wheel flicked upward the same way', () => {
    const up = planSpin(0, 15_000, aim, -22);
    expect([2000, 6000, 10_000].map((t) => stopped(t, up)?.slice(0, 2))).toEqual([
      [-54, 2961],
      [-91, 3019],
      [-102, 2340],
    ]);
  });
});

describe('the drum’s rules', () => {
  const long = Array.from({ length: 30 }, (_, i) => `game ${i}`);
  const eleven = Array.from({ length: 11 }, (_, i) => `game ${i}`);
  const seen = (lines: string[], from = -5, to = 5) => {
    const drum = drumLines(lines);
    for (let place = from; place <= to; place++) drum.at(place);
    return drum;
  };

  it('judge only the places within four and a half lines', () => {
    // Seen at place 6, which is out of sight from 1 and in sight from 2.
    const drum = drumLines(long);
    drum.at(6);
    expect(drum.allows(1.5, 6, 3)).toBe(true);
    expect(drum.allows(1.6, 6, 3)).toBe(false);
    expect(drum.allows(10.4, 6, 3)).toBe(false);
    expect(drum.allows(10.5, 6, 3)).toBe(true);
  });

  it('keep a winner in view from showing again nearby, only where there are lines enough', () => {
    // Game 4 is at place 4. A landing eight places on would show it twice; nine on would not.
    expect(seen(long).allows(0, 12, 4)).toBe(false);
    expect(seen(long).allows(0, 13, 4)).toBe(true);
    expect(seen(eleven).allows(0, 12, 4)).toBe(false);
    expect(seen(long.slice(0, 10)).allows(0, 12, 4)).toBe(true);
  });

  it('move the winner’s own place to the landing’s only where there are lines enough', () => {
    const places = (lines: string[], winner: number, place: number) => {
      const drum = drumLines(lines);
      drum.aim(0, 100, winner);
      return drum.at(place);
    };
    // Place 95 would show game 7 of 11 lines; 100 is where it is aimed.
    expect(places(eleven, 7, 95)).toBe('game 1');
    expect(places(long, 5, 95)).toBe('game 10');
    expect(places(long, 0, 90)).toBe('game 10');
    expect(places(long, 29, 89)).toBe('game 29');
    expect(places(long, 9, 99)).toBe('game 10');
    expect(places(long.slice(0, 10), 5, 95)).toBe('game 5');
  });

  it('forgets places out of view as it aims', () => {
    const drum = drumLines(long);
    drum.aim(0, 20, 5);
    expect(drum.at(20)).toBe('game 5');
    drum.aim(0, 40, 6);
    expect(drum.at(20)).toBe('game 20');
  });
});

describe('the spotlight’s times', () => {
  const sequence = () => {
    const rolls = [0.99, 0.5, 0.01, 0.7, 0.3, 0.9, 0.2];
    let i = 0;
    return () => rolls[i++ % rolls.length]!;
  };
  const rounded = (hops: readonly { at: number; tile: number }[]) => hops.map((hop) => [Math.round(hop.at), hop.tile]);

  it('hop by gaps that grow as the cube of the way gone', () => {
    const hops = planHops(8000, 5, 2, sequence());
    expect(rounded(hops).slice(0, 4)).toEqual([
      [250, 3],
      [327, 1],
      [404, 3],
      [482, 2],
    ]);
    expect(hops).toHaveLength(48);
    expect(rounded(hops).slice(-4)).toEqual([
      [5531, 0],
      [5952, 4],
      [6463, 1],
      [7100, 2],
    ]);
  });

  it('brake by their gaps, keeping what has lit', () => {
    const hops = planHops(8000, 5, 2, sequence());
    expect(rounded(brakeHops(hops, 3000, 5, sequence()).filter((hop) => hop.at > 3000))).toEqual([
      [3140, 3],
      [3350, 0],
      [3630, 4],
      [3980, 1],
      [4400, 2],
    ]);
    // A hop due just as Stop is pressed counts as lit.
    const due = hops[20]!.at;
    expect(brakeHops(hops, due, 5, sequence()).slice(0, 21)).toEqual(hops.slice(0, 21));
    // Five more that would end exactly when it ends anyway change nothing.
    expect(brakeHops(hops, 7100 - 1400, 5, sequence())).toBe(hops);
  });
});

describe('where Stop may land', () => {
  const short = planSpin(0, 15_000, aim);

  it('takes no place that would roll out later than half a second before the end', () => {
    for (let t = 300; t < 14_000; t += 25) {
      const braked = brake(short, t, aim);
      if (braked) expect(braked.at + braked.ms).toBeLessThanOrEqual(short.at + short.ms - 500);
      if (braked) expect(braked.ms).toBeGreaterThanOrEqual(1500);
    }
  });

  it('puts the winner nowhere in particular on a list as long as the drum', () => {
    const eleven = { winner: 3, count: 11 };
    const spin = planSpin(0, 15_000, eleven);
    const braked = brake(spin, 3000, eleven)!;
    expect(wrap(braked.target, 11)).not.toBe(3);
  });

  it('keeps the winner’s target on the roll, whichever way it was flicked from', () => {
    expect(planSpin(20, 1100, aim, 8).target).toBe(27);
    expect(planSpin(20, 1100, aim, -8).target).toBe(13);
  });

  it('counts a touch a tenth of a second old as too old', () => {
    const trail = [
      [0, 0],
      [20, 60],
    ] as const;
    expect(flickSpeed(trail, [100, 120], 60)).toBeCloseTo((1 / 80) * 1000);
  });
});

it('never lets a short list, or a hard flick, roll out later than it may', () => {
  for (const [count, velocity] of [
    [3, undefined],
    [3, 22],
    [11, -8],
    [40, -22],
  ] as const) {
    const short = { winner: 1, count };
    const spin = planSpin(0, 8000, short, velocity);
    for (let t = 0; t < 8000; t += 20) {
      const braked = brake(spin, t, short);
      if (braked) expect(braked.at + braked.ms).toBeLessThanOrEqual(spin.at + spin.ms - 500);
    }
  }
});
