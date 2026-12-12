// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cacheLastBlock } from '../../api/_lib/rulebookSearch.ts';

const mark = { cache_control: { type: 'ephemeral' } };

describe('cacheLastBlock', () => {
  it('turns a final string into a text block carrying the breakpoint', () => {
    expect(cacheLastBlock([{ role: 'user', content: 'find it' }])).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'find it', ...mark }] },
    ]);
  });

  it('marks only the last block of the last message and leaves the input alone', () => {
    const input = [
      { role: 'user' as const, content: 'first' },
      {
        role: 'assistant' as const,
        content: [
          { type: 'text' as const, text: 'a' },
          { type: 'text' as const, text: 'b' },
        ],
      },
    ];
    const out = cacheLastBlock(input);
    expect(out[0]).toBe(input[0]);
    expect(out[1]?.content).toEqual([
      { type: 'text', text: 'a' },
      { type: 'text', text: 'b', ...mark },
    ]);
    expect(input[1]?.content).toEqual([
      { type: 'text', text: 'a' },
      { type: 'text', text: 'b' },
    ]);
  });

  it('leaves no messages, or a final thinking block, unmarked', () => {
    expect(cacheLastBlock([])).toEqual([]);
    const thinking = [
      { role: 'assistant' as const, content: [{ type: 'thinking' as const, thinking: 'x', signature: 's' }] },
    ];
    expect(cacheLastBlock(thinking)).toBe(thinking);
    const empty = [{ role: 'assistant' as const, content: [{ type: 'text' as const, text: '' }] }];
    expect(cacheLastBlock(empty)).toBe(empty);
  });
});
