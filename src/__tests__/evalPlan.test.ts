// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  atPlanLimit,
  ClaudeFailed,
  formatTally,
  newTally,
  planClient,
  planEnv,
  runClaude,
  type RunClaude,
} from '../../eval/plan';
import { requestBacks } from '../../api/_lib/cardBacks';
import { CARD_SYSTEM, requestCards } from '../../api/_lib/cardDraft';

// An eval's Claude on the plan (eval/plan.ts): the site's own requests, answered by `claude -p`.

const source = { name: 'Mud Stomp', players: '2', dur: null, description: '', rulebooks: ['[Page 1]\nPlay.'] };

/** A claude that answers `structured`, noting what it was run with. */
function fake(structured: unknown) {
  const seen: { args: readonly string[]; prompt: string; system: string; cwd: string }[] = [];
  const run: RunClaude = async (args, prompt, { cwd }) => {
    const system = readFileSync(args[args.indexOf('--system-prompt-file') + 1] ?? '', 'utf8');
    seen.push({ args, prompt, system, cwd });
    return JSON.stringify({ structured_output: structured });
  };
  const flag = (name: string) => seen[0]?.args[seen[0].args.indexOf(name) + 1] ?? '';
  return { client: planClient(run), seen, flag };
}

describe('planClient', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('asks for a card part with its tool’s schema, and answers as the tool call', async () => {
    const { client, seen, flag } = fake({ rules: [] });
    const reply = await requestCards(client, source, ['scoring'], { timeoutMs: 1000 });
    expect(reply.stop).toBe('end_turn');
    expect(JSON.parse(reply.text)).toEqual({ scoring: { rules: [] } });
    expect(flag('--model')).toContain('sonnet');
    expect(flag('--effort')).toBe('medium');
    expect(flag('--tools')).toBe('');
    expect((JSON.parse(flag('--json-schema')) as { properties: { rules?: unknown } }).properties.rules).toBeDefined();
    expect(seen[0]?.system).toBe(CARD_SYSTEM);
    expect(seen[0]?.prompt).toContain('[s1] Play.');
    expect(existsSync(seen[0]?.cwd ?? '')).toBe(false);
  });

  it('asks for two parts at once as an object of both', async () => {
    const { client, flag } = fake({ save_scoring: { rules: [] }, save_setup: { lines: [] } });
    const response = await requestCards(client, source, ['scoring', 'setup'], { timeoutMs: 1000 });
    expect(JSON.parse(response.text)).toEqual({ scoring: { rules: [] }, setup: { lines: [] } });
    expect((JSON.parse(flag('--json-schema')) as { required: string[] }).required).toEqual([
      'save_setup',
      'save_scoring',
    ]);
  });

  it('answers the quote check in its own format, as text', async () => {
    const { client, flag } = fake({ items: [] });
    const reply = await requestBacks(client, [{ id: 'a', text: 'b', quote: 'c', line: 'a', kind: 'setup' }], {
      timeoutMs: 1000,
    });
    expect(reply).toMatchObject({ text: '{"items":[]}', stop: 'end_turn' });
    expect(flag('--effort')).toBe('low');
  });

  it('fails a reply with no structured answer', async () => {
    const client = planClient(async () => JSON.stringify({ result: 'usage limit reached' }));
    await expect(requestCards(client, source, ['scoring'], { timeoutMs: 1000 })).rejects.toThrow('usage limit reached');
  });
});

const limited = JSON.stringify({ is_error: true, result: 'You’ve hit your 5-hour limit · resets 3pm' });

describe('atPlanLimit', () => {
  const failed = (printed: string, message = 'claude ended with 1') => new ClaudeFailed(message, printed);

  it('knows a spent plan by the API’s code or words', () => {
    expect(atPlanLimit(failed(limited))).toBe(true);
    expect(atPlanLimit(failed(JSON.stringify({ is_error: true, api_error: 'usage_limit_reached' })))).toBe(true);
    expect(atPlanLimit(failed('', 'claude ended with 1: Claude AI usage limit reached'))).toBe(true);
  });

  it('takes nothing else for one', () => {
    expect(atPlanLimit(failed(JSON.stringify({ is_error: true, result: 'API Error: 429 rate_limit_error' })))).toBe(
      false,
    );
    expect(atPlanLimit(failed(JSON.stringify({ result: 'The usage limit of a card is 3.' })))).toBe(false);
    expect(atPlanLimit(failed('', 'claude ended with no code: '))).toBe(false);
    expect(atPlanLimit(failed(JSON.stringify({ is_error: true, result: 'You hit your rate limit' })))).toBe(false);
    expect(atPlanLimit(new Error('usage limit'))).toBe(false);
  });
});

describe('planClient at the plan’s limit', () => {
  const spent: RunClaude = async () => {
    throw new ClaudeFailed('claude ended with 1', limited);
  };
  const reply = { content: [{ type: 'text', text: '{"items":[]}' }], stop_reason: 'end_turn' };
  const claims = [{ id: 'a', text: 'b', quote: 'c', line: 'a', kind: 'setup' as const }];

  it('sends that request and every later one to the API, signing in once', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const run = vi.fn(spent);
    const create = vi.fn(async () => reply);
    const paid = vi.fn(async () => ({ messages: { create } }) as unknown as Anthropic);
    const client = planClient(run, paid);
    await Promise.all([1, 2].map(() => requestBacks(client, claims, { timeoutMs: 1000 })));
    await requestBacks(client, claims, { timeoutMs: 1000 });
    expect(create).toHaveBeenCalledTimes(3);
    expect(paid).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('fails when there is no API to go to', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(
      requestBacks(
        planClient(spent, async () => null),
        claims,
        { timeoutMs: 1000 },
      ),
    ).rejects.toThrow('no API sign-in');
    await expect(requestBacks(planClient(spent), claims, { timeoutMs: 1000 })).rejects.toThrow('claude ended with 1');
    vi.restoreAllMocks();
  });

  it('stays off the API when claude fails some other way', async () => {
    const paid = vi.fn(async () => null);
    const client = planClient(async () => JSON.stringify({ result: 'no' }), paid);
    await expect(requestBacks(client, claims, { timeoutMs: 1000 })).rejects.toThrow('no structured answer');
    expect(paid).not.toHaveBeenCalled();
  });
});

describe('the tally', () => {
  const claims = [{ id: 'a', text: 'b', quote: 'c', line: 'a', kind: 'setup' as const }];
  const usage = { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 500, output_tokens: 50 };

  it('adds what claude counted on the plan, a failed request’s too', async () => {
    const tally = newTally();
    const printed = JSON.stringify({ structured_output: { items: [] }, usage, total_cost_usd: 0.01 });
    await requestBacks(
      planClient(async () => printed, undefined, tally),
      claims,
      { timeoutMs: 1000 },
    );
    const failing = planClient(
      async () => {
        throw new ClaudeFailed('claude ended with 1', JSON.stringify({ is_error: true, usage, total_cost_usd: 0.01 }));
      },
      undefined,
      tally,
    );
    await expect(requestBacks(failing, claims, { timeoutMs: 1000 })).rejects.toThrow('claude ended');
    expect(tally.plan).toEqual({ requests: 2, input: 3004, output: 100, usd: 0.02 });
    expect(formatTally(tally)).toContain('On the plan: 2 requests, 3,004 tokens in and 100 out, $0.02 at API prices');
    expect(formatTally(tally)).toContain('On paid API credits: nothing');
  });

  it('prices what paid credits answered, where the model’s price is known', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const tally = newTally();
    const reply = { content: [{ type: 'text', text: '{"items":[]}' }], stop_reason: 'end_turn', usage };
    const api = { messages: { create: async () => reply } } as unknown as Anthropic;
    const spent = async () => {
      throw new ClaudeFailed('claude ended with 1: usage limit', 'not json');
    };
    const client = planClient(spent, async () => api, tally);
    await requestBacks(client, claims, { timeoutMs: 1000 });
    expect(tally.plan.requests).toBe(0);
    expect(tally.api.usd).toBeCloseTo((2 * 2 + 1000 * 2.5 + 500 * 0.1 + 50 * 10) / 1_000_000, 9);
    expect(formatTally(tally)).toContain('On paid API credits: 1 requests');
    await client.messages.create({ model: 'other', max_tokens: 1, messages: [] }, { timeout: 1 });
    expect(formatTally(tally)).toContain('no price known for the model');
    vi.restoreAllMocks();
  });
});

describe('planEnv', () => {
  it('drops every API key, so claude signs in with the plan', () => {
    expect(
      planEnv({ PATH: 'p', CLAUDE_CODE_OAUTH_TOKEN: 't', ANTHROPIC_API_KEY: 'k', EVAL_ANTHROPIC_KEY: 'e' }),
    ).toEqual({ PATH: 'p', CLAUDE_CODE_OAUTH_TOKEN: 't' });
  });
});

describe('runClaude', () => {
  /** A folder whose `claude` is this shell script, alone on the PATH. */
  const withClaude = async (script: string) => {
    const dir = await mkdtemp(join(tmpdir(), 'claude-'));
    await writeFile(join(dir, 'claude'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    return { cwd: dir, env: { PATH: `${dir}:/bin:/usr/bin` }, timeout: 10_000 };
  };
  it('sends the prompt on its input and resolves to what it printed', async () => {
    expect(await runClaude([], 'hello', await withClaude('cat'))).toBe('hello');
  });
  it('says what claude said when it ends badly, on either stream', async () => {
    await expect(runClaude([], '', await withClaude('echo over the limit; exit 1'))).rejects.toThrow(
      'claude ended with 1: over the limit',
    );
    await expect(runClaude([], '', await withClaude('echo no login >&2; exit 2'))).rejects.toThrow('no login');
  });
  it('says so when it is stopped, and when claude is not there', async () => {
    await expect(runClaude([], '', { ...(await withClaude('exec tail -f /dev/null')), timeout: 20 })).rejects.toThrow(
      'no code',
    );
    await expect(runClaude([], '', { cwd: tmpdir(), env: { PATH: '/nowhere' }, timeout: 10 })).rejects.toThrow(
      'claude',
    );
  });
});
