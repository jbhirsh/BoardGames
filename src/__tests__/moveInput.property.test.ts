// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { COLLECTION_GROUPS } from '../../api/_db/collectionRules';
import { ARRIVING_MAX } from '../../api/_lib/limits';
import { ApiError } from '../../api/_resolvers/errors';
import { parseGroup, parseLabel } from '../../api/_resolvers/moves';

// What the owner's move form sends (api/_resolvers/moves.ts), over whatever it holds.

const anything = fc.oneof(fc.string(), fc.constant(null), fc.constant(undefined), fc.integer(), fc.object());

/** What `run` answers, or the refusal it threw (any other throw fails the property). */
function outcome<T>(run: () => T): T | ApiError {
  try {
    return run();
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
}

describe('parseLabel, for any input', () => {
  it('answers none, a tidy label within its bound, or a 400, and never throws anything else', async () => {
    await fc.assert(
      fc.property(anything, (raw) => {
        const label = outcome(() => parseLabel(raw));
        if (label instanceof ApiError) {
          expect(label.status).toBe(400);
        } else if (label !== null) {
          expect(label.length).toBeLessThanOrEqual(ARRIVING_MAX);
          expect(label).toBe(label.trim().replace(/\s+/g, ' '));
          expect(label).not.toBe('');
        }
      }),
    );
  });

  it('reads back a label that was already tidy', async () => {
    const tidy = fc
      .stringMatching(/^[A-Za-z0-9]+( [A-Za-z0-9]+){0,3}$/)
      .filter((s) => s.length > 0 && s.length <= ARRIVING_MAX);
    await fc.assert(
      fc.property(tidy, (s) => {
        expect(parseLabel(` ${s}  `)).toBe(s);
      }),
    );
  });
});

describe('parseLabel, by example', () => {
  it('takes none for nothing, collapses spaces, and allows exactly the bound', () => {
    expect(parseLabel(undefined)).toBeNull();
    expect(parseLabel(null)).toBeNull();
    expect(parseLabel('   ')).toBeNull();
    expect(parseLabel(' in \t two   weeks ')).toBe('in two weeks');
    expect(parseLabel('x'.repeat(ARRIVING_MAX))).toBe('x'.repeat(ARRIVING_MAX));
  });

  it('refuses a label of another type, or one a character over the bound', () => {
    expect(() => parseLabel(5)).toThrow('the due label is text');
    expect(() => parseLabel('x'.repeat(ARRIVING_MAX + 1))).toThrow(
      `the due label can be at most ${ARRIVING_MAX} characters`,
    );
  });
});

describe('parseGroup, for any input', () => {
  it("answers one of the collection's groups or a 400", async () => {
    await fc.assert(
      fc.property(anything, (raw) => {
        const group = outcome(() => parseGroup(raw));
        if (group instanceof ApiError) expect(group.status).toBe(400);
        else expect(COLLECTION_GROUPS).toContain(group);
      }),
    );
  });

  it('takes each group as it is', () => {
    for (const g of COLLECTION_GROUPS) expect(parseGroup(g)).toBe(g);
  });
});
