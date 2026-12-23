// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { JUDGE_MODEL, judgeAnswer } from '../../eval/judge.ts';

type Reply = { stop_reason: string; stop_details?: { category: string | null } | null; content: unknown[] };

/** A client whose beta messages.create answers each call with the next of `replies` (a reply, or an error it throws). */
function client(...replies: (Reply | Error)[]) {
  const create = vi.fn((request: unknown) => {
    void request;
    const next = replies.shift();
    if (next === undefined) throw new Error('no more replies');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  return { create, client: { beta: { messages: { create } } } as unknown as Anthropic };
}

const verdict = (text: string): Reply => ({
  stop_reason: 'end_turn',
  content: [
    { type: 'thinking', thinking: '' },
    { type: 'text', text },
  ],
});

/** An error as the SDK throws it, by the fields isTransient reads. */
const sdkError = (fields: { name?: string; status?: number; type?: string }) =>
  Object.assign(new Error('failed'), fields);

describe('judgeAnswer', () => {
  it('asks Sonnet for a structured verdict at medium effort, with the server falling back on a refusal', async () => {
    const { client: c, create } = client(verdict('{"verdict":"PASS","reason":"ok"}'));

    expect(await judgeAnswer(c, 'the prompt')).toBe('{"verdict":"PASS","reason":"ok"}');

    expect(JUDGE_MODEL).toBe('claude-sonnet-5-6');
    expect(create).toHaveBeenCalledWith({
      model: 'claude-sonnet-5-6',
      max_tokens: 16384,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: { verdict: { type: 'string', enum: ['PASS', 'FAIL'] }, reason: { type: 'string' } },
            required: ['verdict', 'reason'],
            additionalProperties: false,
          },
        },
      },
      messages: [{ role: 'user', content: 'the prompt' }],
    });
  });

  it('tries once more at once when Anthropic fails for a moment, and no more', async () => {
    const overloaded = sdkError({ status: 529, type: 'overloaded_error' });
    const ok = client(overloaded, verdict('{"verdict":"FAIL","reason":"x"}'));
    expect(await judgeAnswer(ok.client, 'p')).toBe('{"verdict":"FAIL","reason":"x"}');
    expect(ok.create).toHaveBeenCalledTimes(2);

    const twice = client(overloaded, overloaded, verdict('{}'));
    await expect(judgeAnswer(twice.client, 'p')).rejects.toBe(overloaded);
    expect(twice.create).toHaveBeenCalledTimes(2);
  });

  it('does not retry a failure that one more try would repeat', async () => {
    const bad = sdkError({ name: 'BadRequestError', status: 400, type: 'invalid_request_error' });
    const { client: c, create } = client(bad, verdict('{}'));
    await expect(judgeAnswer(c, 'p')).rejects.toBe(bad);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('throws on a refusal, naming its category, and on a reply that stopped short of its end', async () => {
    await expect(
      judgeAnswer(client({ stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] }).client, 'p'),
    ).rejects.toThrow('the judge refused (cyber)');
    await expect(
      judgeAnswer(client({ stop_reason: 'refusal', stop_details: null, content: [] }).client, 'p'),
    ).rejects.toThrow('the judge refused (no category)');
    for (const stop of ['max_tokens', 'model_context_window_exceeded', 'pause_turn']) {
      await expect(judgeAnswer(client({ stop_reason: stop, content: [] }).client, 'p')).rejects.toThrow(
        `the judge stopped early (${stop})`,
      );
    }
  });
});
