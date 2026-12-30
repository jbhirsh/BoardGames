// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import {
  CANDIDATES_MAX,
  REPORT_SCHEMA,
  keepAwards,
  realAwardSearch,
  type AwardsWanted,
} from '../../api/_lib/awardSearch';

// Generate's search helper: what it keeps of what the model reported, and how it drives the model.

const good = { name: 'Origins Awards', year: 1996, result: 'Nominee', url: 'https://example.com/a' };

describe('keepAwards', () => {
  it('keeps a clean report, and nothing the game already shows', () => {
    const known = [{ name: 'Origins-Awards', year: 1996, result: 'Winner' }];
    expect(keepAwards({ awards: [good] }, [], 2026)).toEqual([
      { name: 'Origins Awards', year: 1996, result: 'Nominee', source: 'example.com' },
    ]);
    expect(keepAwards({ awards: [good] }, known, 2026)).toEqual([]);
  });

  it('drops a bad year, result or source, and a repeat, and answers nothing for a report of the wrong shape', () => {
    const bad = [
      { ...good, year: 1899 },
      { ...good, year: 2027 },
      { ...good, year: 1996.5 },
      { ...good, result: 'Champion' },
      { ...good, url: 'http://example.com' },
      { ...good, url: 'https://user:pw@example.com' },
      { ...good, name: '   ' },
    ];
    expect(keepAwards({ awards: [...bad, good, good] }, [], 2026)).toHaveLength(1);
    for (const wrong of [null, 'x', {}, { awards: 'x' }, { awards: [{ name: 1 }] }])
      expect(keepAwards(wrong, [], 2026)).toEqual([]);
  });

  it('keeps at most CANDIDATES_MAX', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...good, name: `Prize ${i}` }));
    expect(keepAwards({ awards: many }, [], 2026)).toHaveLength(CANDIDATES_MAX);
  });
});

const wanted: AwardsWanted = {
  name: 'Catan',
  bggId: 13,
  year: 1995,
  known: [{ name: 'Fan', year: 2000, result: 'Winner' }],
};

/** A client whose answers are `replies` in turn. */
function fake(replies: Record<string, unknown>[]) {
  const create = vi.fn(() => Promise.resolve(replies.shift() as unknown as Anthropic.Message));
  return { client: { messages: { create } } as unknown as Anthropic, create };
}

describe('realAwardSearch', () => {
  it('answers the report the model makes, asking for the cheap model with web search and the report tool', async () => {
    const input = { awards: [good] };
    const { client, create } = fake([
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'report_awards', input }] as never },
    ]);
    expect(await realAwardSearch(client)(wanted, 1000)).toEqual(input);
    const [body, options] = create.mock.calls[0] as unknown as [Record<string, unknown>, { signal: AbortSignal }];
    expect(body.model).toBe('claude-sonnet-5-6');
    expect((body.tools as { name: string }[]).map((t) => t.name)).toEqual(['web_search', 'report_awards']);
    expect(JSON.stringify(body.messages)).toContain('Catan');
    expect(JSON.stringify(body.messages)).toContain('Fan, 2000 (Winner)');
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('carries on when the model pauses, and gives up with nothing when it ends without a report', async () => {
    const paused = { stop_reason: 'pause_turn', content: [{ type: 'text', text: 'searching' }] as never };
    const report = {
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id: 't', name: 'report_awards', input: { awards: [] } }] as never,
    };
    const a = fake([paused, paused, report]);
    expect(await realAwardSearch(a.client)(wanted)).toEqual({ awards: [] });
    expect(a.create).toHaveBeenCalledTimes(3);
    expect(await realAwardSearch(fake([{ stop_reason: 'end_turn', content: [] }]).client)(wanted)).toBeNull();
    const endless = Array.from({ length: 20 }, () => paused);
    expect(await realAwardSearch(fake(endless).client)(wanted)).toBeNull();
  });

  it('says no known honours as none, and an unknown year without one', async () => {
    const { client, create } = fake([{ stop_reason: 'end_turn', content: [] }]);
    await realAwardSearch(client)({ name: 'X', bggId: 1, year: null, known: [] });
    const text = JSON.stringify((create.mock.calls[0] as unknown as [{ messages: unknown }])[0].messages);
    expect(text).toContain('(none)');
    expect(text).not.toContain('published');
  });
});

describe('REPORT_SCHEMA', () => {
  it('uses no keyword the API refuses on a tool schema', () => {
    expect(JSON.stringify(REPORT_SCHEMA)).not.toMatch(/maxItems|minItems|minLength|maxLength|minimum|maximum/);
  });
});
