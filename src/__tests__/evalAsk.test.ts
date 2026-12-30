// @vitest-environment node
import { streamOf } from './helpers/stream';
import { beforeEach, describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { firstRulebookHeader, NoRulesText, otherRulebooksNote, rulebookHeader } from '../../api/_lib/rulesAssistant.ts';
import { askRulesAssistant } from '../../eval/ask.ts';
import { readerOf } from './helpers/rulesReader.ts';

/** What each messages.stream call plays: its events, or an error the request fails with. */
const sdk = {
  plays: [] as (Record<string, unknown>[] | Error)[],
  requests: [] as { messages: { content: unknown }[] }[],
};

/** The run's one client, as run-eval.ts hands it over: only messages.stream is used. */
const client = {
  messages: {
    stream: (params: { messages: { content: unknown }[] }) => {
      sdk.requests.push(params);
      const play = sdk.plays.shift() ?? [];
      return {
        withResponse: () => (play instanceof Error ? Promise.reject(play) : Promise.resolve({})),
        abort: () => {},
        [Symbol.asyncIterator]: () => streamOf(...(play instanceof Error ? [] : play)),
      };
    },
  },
} as unknown as Anthropic;

const text = (t: string) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } });
const stop = (reason: string, category: string | null = null) => ({
  type: 'message_delta',
  delta: { stop_reason: reason, stop_details: category ? { category } : null },
  usage: { output_tokens: 1 },
});

/** The rules text the last request was grounded in. */
function grounding(): string {
  const first = sdk.requests.at(-1)?.messages[0].content as { text: string }[];
  return first[0].text;
}

/** The rules text in the database, as the eval reads it. */
const { reader } = readerOf({
  uno: 'UNO RULES',
  'ticket-to-ride': 'BASE',
  'ticket-to-ride.europe': 'EUROPE',
  catan: 'CATAN',
  'catan.5-6-player-extension': 'X',
  'catan.cities-and-knights': 'Y',
});

beforeEach(() => {
  sdk.plays = [];
  sdk.requests = [];
});

describe('askRulesAssistant', () => {
  it('tells onUsage the tokens the answer used, once, as the API counted them', async () => {
    const seen: unknown[] = [];
    sdk.plays = [
      [
        {
          type: 'message_start',
          message: { usage: { input_tokens: 3, cache_creation_input_tokens: 100, cache_read_input_tokens: 0 } },
        },
        text('Seven.'),
        stop('end_turn'),
      ],
    ];
    await askRulesAssistant(client, { slug: 'uno', reader, message: 'q', onUsage: (u) => seen.push(u) });
    expect(seen).toEqual([{ input: 3, cacheWrite: 100, cacheRead: 0, output: 1 }]);
  });

  it("loads the rules text, streams the answer on the run's client, and joins its text", async () => {
    sdk.plays = [[text('Seven '), text('cards.'), stop('end_turn')]];

    expect(await askRulesAssistant(client, { slug: 'uno', reader, message: 'How many cards?' })).toBe('Seven cards.');

    expect(grounding()).toBe('Here are the complete rules for the game:\n\nUNO RULES');
    expect(sdk.requests[0].messages.at(-1)).toEqual({ role: 'user', content: 'How many cards?' });
  });

  it("reads the named parts with the game's own rules, then names the ones it left out", async () => {
    sdk.plays = [[text('Three.')], [text('Use the extension.')]];
    await askRulesAssistant(client, { slug: 'ticket-to-ride', parts: ['europe'], reader, message: 'Stations?' });
    expect(grounding()).toBe(
      'Here are the complete rules for the game:\n\n' +
        `${firstRulebookHeader('ticket-to-ride')}BASE${rulebookHeader('europe')}EUROPE`,
    );

    await askRulesAssistant(client, { slug: 'catan', reader, message: 'Five players?' });
    expect(grounding()).toBe(
      'Here are the complete rules for the game:\n\nCATAN' +
        otherRulebooksNote(['5-6-player-extension', 'cities-and-knights']),
    );
  });

  it('tries once more at once when Anthropic fails for a moment', async () => {
    sdk.plays = [Object.assign(new Error('overloaded'), { status: 529 }), [text('Fine.')]];
    expect(await askRulesAssistant(client, { slug: 'uno', reader, message: 'q' })).toBe('Fine.');
    expect(sdk.requests).toHaveLength(2);
  });

  it('throws on a refusal, so the eval counts an error, not a wrong answer', async () => {
    sdk.plays = [[stop('refusal', 'cyber')]];
    await expect(askRulesAssistant(client, { slug: 'uno', reader, message: 'q' })).rejects.toThrow(
      'the assistant refused (cyber)',
    );
  });

  it('propagates a missing-rules error before any call', async () => {
    await expect(askRulesAssistant(client, { slug: 'no-such-game', reader, message: 'q' })).rejects.toThrow(
      NoRulesText,
    );
    expect(sdk.requests).toHaveLength(0);
  });
});
