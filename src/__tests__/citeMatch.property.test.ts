// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { findCitedAcross } from '../utils/citeMatch';

// A passage cut at the seam (#594): wherever a quote is cut, and whatever stands around it (page numbers,
// running feet and heads, the rest of the page), its two halves are what is marked, and they rejoin to it.

const some = (of: string[], min: number, max: number) =>
  fc.array(fc.constantFrom(...of), { minLength: min, maxLength: max }).map((w) => w.join(' '));
const quoted = (min: number) =>
  some(['knight', 'robber', 'village', 'perform', 'action', 'turn', 'the', 'and'], min, 20);
const around = some(['9', 'cities', 'rules', 'harbor', 'barley', 'quartz'], 0, 12);
const joined = (...parts: string[]) => parts.filter(Boolean).join(' ');

describe('findCitedAcross', () => {
  it('marks exactly the two halves of a quote, whatever stands around them', () => {
    fc.assert(
      fc.property(quoted(1), quoted(1), around, around, around, around, (head, tail, over, foot, top, under) => {
        const first = joined(over, head, foot);
        const next = joined(top, tail, under);
        const at = findCitedAcross(first, next, `${head} ${tail}`)!;
        expect(first.slice(...at.match!)).toBe(head);
        expect(next.slice(...at.next!)).toBe(tail);
        expect(at.passage).toBe(`${head} ${tail}`);
      }),
    );
  });

  it('never throws, and never marks an empty part, on any pages and quote', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.string(), (first, next, quote) => {
        const at = findCitedAcross(first, next, quote);
        if (at?.match) expect(first.slice(...at.match)).not.toBe('');
        if (at?.next) expect(next.slice(...at.next)).not.toBe('');
      }),
    );
  });
});
