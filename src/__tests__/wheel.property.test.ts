// @vitest-environment node
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  brake,
  brakeHops,
  drumLines,
  flickSpeed,
  flickStart,
  FACES,
  LIT_MS,
  planHops,
  planSpin,
  SPIN_MAX_MS,
  SPIN_MIN_MS,
  spinAt,
  spinEnd,
  spinMs,
  wrap,
} from '../utils/wheel';

// A finger's flick and a press of Stop come from a person, at any moment.

const total = fc.double({ min: SPIN_MIN_MS, max: SPIN_MAX_MS, noNaN: true });
const aim = fc
  .integer({ min: 1, max: 200 })
  .chain((count) => fc.record({ count: fc.constant(count), winner: fc.nat(count - 1) }));
const velocity = fc.option(
  fc.double({ min: 8, max: 22, noNaN: true }).chain((v) => fc.constantFrom(v, -v)),
  { nil: undefined },
);
const unit = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });

describe('the wheel, whatever is done to it', () => {
  it('always takes 8 to 20 seconds', async () => {
    await fc.assert(
      fc.property(unit, (roll) => {
        const ms = spinMs(() => roll);
        expect(ms >= 8000 && ms < 20_000).toBe(true);
      }),
    );
  });

  it('ends on time, on the winner where the list is short', async () => {
    await fc.assert(
      fc.property(total, aim, velocity, (ms, to, v) => {
        const spin = planSpin(0, ms, to, v);
        expect(spinEnd(spin)).toBeCloseTo(ms);
        if (to.count < 2 * FACES) expect(wrap(spin.target, to.count)).toBe(to.winner);
        expect((spin.target - Math.round(spin.from)) * spin.dir).toBeGreaterThanOrEqual(7);
      }),
    );
  });

  it('never takes longer for being stopped', async () => {
    await fc.assert(
      fc.property(total, aim, velocity, fc.double({ min: 0, max: 20_000, noNaN: true }), (ms, to, v, t) => {
        const spin = planSpin(0, ms, to, v);
        const braked = brake(spin, t, to);
        if (braked) expect(spinEnd(braked)).toBeLessThanOrEqual(spinEnd(spin));
      }),
    );
  });

  it('is never faster for being stopped, lands on the winner and ends no later', async () => {
    await fc.assert(
      fc.property(total, aim, velocity, fc.double({ min: 0, max: 20_000, noNaN: true }), (ms, to, v, t) => {
        const spin = planSpin(0, ms, to, v);
        const lines = Array.from({ length: to.count }, (_, i) => i);
        const drum = drumLines(lines);
        drum.aim(0, spin.target, to.winner);
        const from = spinAt(spin, t).p;
        for (let place = Math.round(from) - 5; place <= Math.round(from) + 5; place++) drum.at(place);
        const braked = brake(spin, t, to, (target) => drum.allows(from, target, to.winner));
        if (!braked) return;
        for (const after of [t, Math.max(t, braked.at), Math.max(t, braked.at) + 50])
          expect(spinAt(braked, after).speed).toBeLessThanOrEqual(
            spinAt(spin, after < braked.at ? t : Math.max(t, spin.at)).speed * 1.1 + 0.01,
          );
        expect(spinEnd(braked)).toBeLessThanOrEqual(spinEnd(spin));
        drum.aim(from, braked.target, to.winner);
        expect(drum.at(braked.target)).toBe(to.winner);
      }),
      { numRuns: 500 },
    );
  });

  it('rests the spotlight on the winner, on time, and no later for being stopped', async () => {
    const table = fc
      .integer({ min: 1, max: 15 })
      .chain((count) => fc.record({ count: fc.constant(count), winner: fc.nat(count - 1) }));
    await fc.assert(
      fc.property(
        total,
        table,
        fc.double({ min: 0, max: 20_000, noNaN: true }),
        unit,
        (ms, { count, winner }, t, roll) => {
          const hops = planHops(ms, count, winner, () => roll);
          for (const plan of [hops, brakeHops(hops, t, count, () => roll)]) {
            expect(plan.at(-1)!.tile).toBe(winner);
            expect(plan.at(-1)!.at).toBeLessThanOrEqual(ms - LIT_MS);
            expect(plan.every((hop) => hop.tile >= 0 && hop.tile < count)).toBe(true);
          }
        },
      ),
    );
  });

  it('makes of any drag either nothing or a speed within its limits', async () => {
    const touch = fc.tuple(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: -5000, max: 5000 }));
    await fc.assert(
      fc.property(fc.array(touch), touch, fc.integer({ min: 1, max: 100 }), (trail, end, row) => {
        const speed = flickStart(flickSpeed(trail, end, row));
        if (speed !== null) expect(Math.abs(speed) >= 8 && Math.abs(speed) <= 22).toBe(true);
      }),
    );
  });
});
