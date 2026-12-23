// An eval's Claude, on the owner's plan (the cards eval's so far): a stand-in for the SDK client that answers each request
// through Claude Code's `claude -p`, which signs in with the subscription (CLAUDE_CODE_OAUTH_TOKEN in
// CI, or a machine's own login), so a run spends the plan's usage and no API credits. requestCards and
// requestBacks build their requests as they do for the site; only the way they are sent differs.
// Once the plan is at its usage limit, and only then, the rest of the run goes to the API, on paid
// credits: any other failure is the run's. Each request's tokens and cost are added to a Tally,
// which a run prints (formatTally).
//
// What that leaves out: Claude Code holds the answer to the tools' JSON schema its own way, so a run
// doesn't show that the API accepts the strict tools, nor apply max_tokens or tool_choice.

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';

/** Runs `claude` with `args` in `cwd`, `prompt` on its input; resolves to what it printed. */
export type RunClaude = (
  args: readonly string[],
  prompt: string,
  options: { cwd: string; env: NodeJS.ProcessEnv; timeout: number },
) => Promise<string>;

/** claude ended badly; `printed` is what it wrote out, where `--output-format json` puts its error. */
export class ClaudeFailed extends Error {
  readonly printed: string;
  constructor(message: string, printed: string) {
    super(message);
    this.printed = printed;
  }
}

/** The API's words for a spent plan ("You've hit your 5-hour limit"); a rate limit or overload is not one. */
const LIMIT_TEXT = /(spend|spending|usage) limit|hit your (?![\w -]{0,30}rate limit)[\w -]{0,30}limit/i;

/** Whether claude failed because the plan is at its usage limit, read from its error, never from an answer. */
export function atPlanLimit(err: unknown): boolean {
  if (!(err instanceof ClaudeFailed)) return false;
  let result: { is_error?: unknown; api_error?: unknown; result?: unknown };
  try {
    result = JSON.parse(err.printed) as typeof result;
  } catch {
    return LIMIT_TEXT.test(err.message);
  }
  if (result.is_error !== true) return false;
  return (
    result.api_error === 'usage_limit_reached' || (typeof result.result === 'string' && LIMIT_TEXT.test(result.result))
  );
}

export const runClaude: RunClaude = (args, prompt, options) =>
  new Promise((resolve, reject) => {
    const child = spawn('claude', args, { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    // Decoded by the stream, which holds a character split across two chunks until it is whole.
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (err += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out);
      else
        reject(new ClaudeFailed(`claude ended with ${code ?? 'no code'}: ${(err || out).trim().slice(0, 500)}`, out));
    });
    // A claude that ends before reading it all closes the pipe: its exit says why.
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });

/** The environment claude gets: this one, less every API key, so it can only sign in with the plan. */
export function planEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.startsWith('ANTHROPIC_') && name !== 'EVAL_ANTHROPIC_KEY'),
  );
}

type Params = Anthropic.MessageCreateParamsNonStreaming;

/** What one way of paying was asked: requests, tokens read and written, and dollars at API prices. */
export type Spent = { requests: number; input: number; output: number; usd: number };

/** A run's requests, by who paid. */
export type Tally = { plan: Spent; api: Spent };

export const newTally = (): Tally => ({
  plan: { requests: 0, input: 0, output: 0, usd: 0 },
  api: { requests: 0, input: 0, output: 0, usd: 0 },
});

type Usage = {
  input_tokens?: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  output_tokens?: number;
};

/** The API's dollars per million tokens, in and out; a cache write costs 1.25 times the first, a read 0.05. */
const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-6': [2, 10],
};

/** Adds a request's usage to `spent`; `usd` is what it cost, or is worked out from the model's prices. */
function count(spent: Spent, usage: Usage | undefined, model: string, usd?: number): void {
  const [input = 0, write = 0, read = 0, output = 0] = [
    usage?.input_tokens,
    usage?.cache_creation_input_tokens ?? 0,
    usage?.cache_read_input_tokens ?? 0,
    usage?.output_tokens,
  ];
  const [inPrice, outPrice] = PRICES[model] ?? [NaN, NaN];
  spent.requests += 1;
  spent.input += input + write + read;
  spent.output += output;
  spent.usd += usd ?? ((input + write * 1.25 + read * 0.05) * inPrice + output * outPrice) / 1_000_000;
}

const line = ({ requests, input, output, usd }: Spent) =>
  `${requests} requests, ${input.toLocaleString('en-US')} tokens in and ${output.toLocaleString('en-US')} out, ` +
  (Number.isNaN(usd) ? 'no price known for the model' : `$${usd.toFixed(2)}`);

/** A run's spending, in two lines: what the plan answered (nothing billed) and what paid credits did. */
export const formatTally = ({ plan, api }: Tally): string =>
  [
    `On the plan: ${line(plan)} at API prices (Claude Code's count, its own prompt included; not billed)`,
    api.requests ? `On paid API credits: ${line(api)}` : 'On paid API credits: nothing',
  ].join('\n');

const textOf = (content: Params['messages'][number]['content']): string =>
  typeof content === 'string'
    ? content
    : content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n\n');

/** The tools the request's last block asks to be called (cardDraft.ts's `toolNames`). */
function askedTools(params: Params): Anthropic.Tool[] {
  const content = params.messages.at(-1)?.content;
  const last = typeof content === 'string' ? content : textOf(content?.slice(-1) ?? []);
  const [ask = ''] = last.split('\n');
  return (params.tools as Anthropic.Tool[]).filter((tool) => ask.includes(`the tool ${tool.name}`));
}

/** The schema claude must answer to: the request's own format, else an object holding each asked tool's input. */
function schemaOf(params: Params, tools: readonly Anthropic.Tool[]): object {
  const format = params.output_config?.format;
  if (format) return format.schema;
  if (tools.length === 1 && tools[0]) return tools[0].input_schema;
  return {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(tools.map((tool) => [tool.name, tool.input_schema])),
    required: tools.map((tool) => tool.name),
  };
}

/** Claude's structured answer as the message the API would have sent. */
function messageOf(params: Params, tools: readonly Anthropic.Tool[], answer: unknown): Anthropic.Message {
  const content = params.output_config?.format
    ? [{ type: 'text', text: JSON.stringify(answer) }]
    : tools.map((tool) => ({
        type: 'tool_use',
        id: tool.name,
        name: tool.name,
        input: tools.length === 1 ? answer : (answer as Record<string, unknown>)[tool.name],
      }));
  return { content, stop_reason: params.output_config?.format ? 'end_turn' : 'tool_use' } as Anthropic.Message;
}

/** The tokens and dollars claude printed, added to the plan's, a failed request's too. */
function countPrinted(tally: Tally, model: string, printed: string): void {
  try {
    const { usage, total_cost_usd: usd } = JSON.parse(printed) as { usage?: Usage; total_cost_usd?: number };
    if (usage) count(tally.plan, usage, model, usd);
  } catch {
    // Not JSON: nothing was counted to add.
  }
}

async function answer(params: Params, timeout: number, run: RunClaude, tally: Tally): Promise<Anthropic.Message> {
  const tools = params.output_config?.format ? [] : askedTools(params);
  const dir = await mkdtemp(join(tmpdir(), 'cards-eval-'));
  try {
    const system = join(dir, 'system.txt');
    await writeFile(system, typeof params.system === 'string' ? params.system : '');
    // No tools, settings, skills or servers of this checkout's: the request's words are all it reads.
    const args = [
      '-p',
      ...['--model', params.model, '--effort', params.output_config?.effort ?? 'medium'],
      ...['--system-prompt-file', system, '--json-schema', JSON.stringify(schemaOf(params, tools))],
      ...['--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--setting-sources', 'project'],
      ...['--output-format', 'json'],
    ];
    const prompt = params.messages.map((m) => textOf(m.content)).join('\n\n');
    let printed: string;
    try {
      printed = await run(args, prompt, { cwd: dir, env: planEnv(process.env), timeout });
    } catch (err) {
      if (err instanceof ClaudeFailed) countPrinted(tally, params.model, err.printed);
      throw err;
    }
    countPrinted(tally, params.model, printed);
    const { structured_output: structured } = JSON.parse(printed) as { structured_output?: unknown };
    if (structured === undefined)
      throw new ClaudeFailed(`claude gave no structured answer: ${printed.slice(0, 500)}`, printed);
    return messageOf(params, tools, structured);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * The part of the SDK client that requestCards and requestBacks use, answered on the plan. `paid`
 * signs in to the API, or gives null; it is asked once, the first time the plan is at its limit.
 */
export function planClient(
  run: RunClaude = runClaude,
  paid?: () => Promise<Anthropic | null>,
  tally: Tally = newTally(),
): Anthropic {
  let api: Promise<Anthropic | null> | undefined;
  const create = async (params: Params, options: { timeout: number }): Promise<Anthropic.Message> => {
    if (!api) {
      try {
        return await answer(params, options.timeout, run, tally);
      } catch (err) {
        if (!paid || !atPlanLimit(err)) throw err;
        if (!api) console.log('The plan is at its usage limit: the rest goes to the API, on paid credits');
      }
      api ??= paid();
    }
    const client = await api;
    if (!client) throw new Error('the plan is at its usage limit, and there is no API sign-in to go on with');
    const message = await client.messages.create(params, options);
    count(tally.api, message.usage, params.model);
    return message;
  };
  return { messages: { create } } as unknown as Anthropic;
}
