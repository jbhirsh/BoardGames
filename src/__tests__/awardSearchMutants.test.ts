// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { keepAwards, realAwardSearch, type AwardsWanted } from '../../api/_lib/awardSearch';

// Generate's search helper at its edges: the key that says two honours are one, the year range it
// accepts, and exactly how the model is asked and re-asked.

const good = { name: 'Origins Awards', year: 1996, result: 'Nominee', url: 'https://example.com/a' };

describe('keepAwards, at its edges', () => {
  it('tells two honours apart by their letters and their year, not by their case or marks', () => {
    const known = (name: string, year: number | null) => [{ name, year, result: 'Winner' }];
    // The same letters in another case or with other marks are one honour.
    expect(keepAwards({ awards: [good] }, known('ORIGINS awards!', 1996), 2026)).toEqual([]);
    // Another year is another honour.
    expect(keepAwards({ awards: [good] }, known('Origins Awards', 2000), 2026)).toHaveLength(1);
    expect(keepAwards({ awards: [good] }, known('Origins Awards', null), 2026)).toHaveLength(1);
    // Letters that differ only when upper-cased (ß and ss) are not one.
    const eszett = { ...good, name: 'Maß Prize' };
    expect(keepAwards({ awards: [eszett] }, known('Mass Prize', 1996), 2026)).toHaveLength(1);
    // A year that is the same, with a name that differs only by the marks, is one even among its own repeats.
    expect(keepAwards({ awards: [good, { ...good, name: 'origins-awards' }] }, [], 2026)).toHaveLength(1);
    expect(keepAwards({ awards: [good, { ...good, year: 1997 }] }, [], 2026)).toHaveLength(2);
  });

  it('cuts a long name at 200 characters and leaves no space at its end', () => {
    const name = `${'a'.repeat(199)} b${'c'.repeat(50)}`;
    expect(keepAwards({ awards: [{ ...good, name }] }, [], 2026)[0]?.name).toBe('a'.repeat(199));
  });

  it('takes a year from 1900 to this one, both ends in', () => {
    const years = (...ys: number[]) => keepAwards({ awards: ys.map((year) => ({ ...good, year })) }, [], 2026);
    expect(years(1900).map((a) => a.year)).toEqual([1900]);
    expect(years(2026).map((a) => a.year)).toEqual([2026]);
    expect(years(1899, 2027)).toEqual([]);
  });

  it('drops one with no usable name, source or result, one at a time', () => {
    expect(keepAwards({ awards: [{ ...good, name: '' }] }, [], 2026)).toEqual([]);
    expect(keepAwards({ awards: [{ ...good, url: 'nonsense' }] }, [], 2026)).toEqual([]);
    expect(keepAwards({ awards: [{ ...good, result: 'Champion' }] }, [], 2026)).toEqual([]);
  });
});

const wanted: AwardsWanted = { name: 'Catan', bggId: 13, year: 1995, known: [] };
const paused = { stop_reason: 'pause_turn', content: [{ type: 'text', text: 'searching' }] };

/** A client whose answers are `replies` in turn, recording each request as it was sent. */
function fake(replies: Record<string, unknown>[]) {
  const sent: Record<string, unknown>[] = [];
  const create = vi.fn(async (body: Record<string, unknown>) => {
    sent.push(structuredClone(body));
    return replies.shift() as unknown as Anthropic.Message;
  });
  return { client: { messages: { create } } as unknown as Anthropic, create, sent };
}

describe('realAwardSearch, at its edges', () => {
  it('says the year it was published, and each known honour with its year only when it has one', async () => {
    const { client, sent } = fake([{ stop_reason: 'end_turn', content: [] }]);
    await realAwardSearch(client)({
      ...wanted,
      known: [
        { name: 'Fan', year: 2000, result: 'Winner' },
        { name: 'Undated', year: null, result: 'Nominee' },
      ],
    });
    const prompt = (sent[0]!.messages as { content: string }[])[0]!.content;
    expect(prompt).toContain('"Catan" (BoardGameGeek id 13, published 1995)');
    expect(prompt).toContain('- Fan, 2000 (Winner)\n- Undated (Nominee)');
    expect(prompt).not.toContain('null');
  });

  it('asks with a low effort and a strict report tool', async () => {
    const { client, sent } = fake([{ stop_reason: 'end_turn', content: [] }]);
    await realAwardSearch(client)(wanted);
    expect(sent[0]!.output_config).toEqual({ effort: 'low' });
    const tools = sent[0]!.tools as { name: string; strict?: boolean }[];
    expect(tools.find((t) => t.name === 'report_awards')?.strict).toBe(true);
  });

  it('takes the report tool’s call, not another tool’s or another block’s', async () => {
    const report = { type: 'tool_use', id: 'r', name: 'report_awards', input: { awards: [] } };
    const other = { type: 'tool_use', id: 'o', name: 'web_search', input: { query: 'x' } };
    const named = { type: 'text', name: 'report_awards', text: 'hello' };
    for (const content of [
      [other, report],
      [named, report],
      [{ type: 'text', text: 'a' }, report],
    ]) {
      const { client } = fake([{ stop_reason: 'tool_use', content }]);
      expect(await realAwardSearch(client)(wanted)).toEqual({ awards: [] });
    }
    // With no report call among the blocks, a finished answer is none.
    const { client } = fake([{ stop_reason: 'end_turn', content: [other, named] }]);
    expect(await realAwardSearch(client)(wanted)).toBeNull();
  });

  it('hands its own pause back to the model, and stops after six turns', async () => {
    const report = {
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id: 'r', name: 'report_awards', input: 1 }],
    };
    const a = fake([paused, report]);
    expect(await realAwardSearch(a.client)(wanted)).toBe(1);
    const second = a.sent[1]!.messages as { role: string; content: unknown }[];
    expect(second).toHaveLength(2);
    expect(second[1]).toEqual({ role: 'assistant', content: paused.content });
    const endless = fake(Array.from({ length: 20 }, () => ({ ...paused })));
    expect(await realAwardSearch(endless.client)(wanted)).toBeNull();
    expect(endless.create).toHaveBeenCalledTimes(6);
  });
});
