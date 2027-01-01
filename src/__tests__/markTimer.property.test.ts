// @vitest-environment node
import * as fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { runsOf } from '../data/lineMarks';
import { markTimer } from '../utils/markTimer';

const words = fc
  .array(
    fc.constantFrom('the', 'timer', 'sand', '60-second', 'without', 'a', 'person', '.', '**', '{', '}', ' ', 'Timer'),
    {
      maxLength: 14,
    },
  )
  .map((w) => w.join(' '));

describe('markTimer, any line', () => {
  it('only ever adds one mark, and keeps the words', async () => {
    await fc.assert(
      fc.property(words, (text) => {
        const marked = markTimer(text, { done: false });
        expect(marked.replace(/\{timer: ([^{}]*)\}/, '$1')).toBe(text);
        expect(() => runsOf(marked)).not.toThrow();
      }),
    );
  });
});
