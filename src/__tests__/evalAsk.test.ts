// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { loadRulesText, otherRulebooksNote, rulebookHeader } from '../../api/_lib/rulesAssistant.ts';
import { askRulesAssistant } from '../../eval/ask.ts';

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
        async *[Symbol.asyncIterator]() {
          if (!(play instanceof Error)) yield* play;
        },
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

beforeEach(() => {
  sdk.plays = [];
  sdk.requests = [];
});

describe('askRulesAssistant', () => {
  it("loads the rules text, streams the answer on the run's client, and joins its text", async () => {
    sdk.plays = [[text('Seven '), text('cards.'), stop('end_turn')]];

    expect(await askRulesAssistant(client, { slug: 'uno', message: 'How many cards?' })).toBe('Seven cards.');

    expect(grounding()).toBe('Here are the complete rules for the game:\n\n' + loadRulesText('uno'));
    expect(sdk.requests[0].messages.at(-1)).toEqual({ role: 'user', content: 'How many cards?' });
  });

  it("reads the named parts with the game's own rules, then names the ones it left out", async () => {
    sdk.plays = [[text('Three.')], [text('Use the extension.')]];
    await askRulesAssistant(client, { slug: 'ticket-to-ride', parts: ['europe'], message: 'Stations?' });
    expect(grounding()).toBe(
      'Here are the complete rules for the game:\n\n' + loadRulesText('ticket-to-ride', ['europe']),
    );
    expect(grounding()).toContain(rulebookHeader('europe'));

    await askRulesAssistant(client, { slug: 'catan', message: 'Five players?' });
    expect(grounding()).toBe(
      'Here are the complete rules for the game:\n\n' +
        loadRulesText('catan') +
        otherRulebooksNote(['5-6-player-extension', 'cities-and-knights']),
    );
  });

  it('tries once more at once when Anthropic fails for a moment', async () => {
    sdk.plays = [Object.assign(new Error('overloaded'), { status: 529 }), [text('Fine.')]];
    expect(await askRulesAssistant(client, { slug: 'uno', message: 'q' })).toBe('Fine.');
    expect(sdk.requests).toHaveLength(2);
  });

  it('throws on a refusal, so the eval counts an error, not a wrong answer', async () => {
    sdk.plays = [[stop('refusal', 'cyber')]];
    await expect(askRulesAssistant(client, { slug: 'uno', message: 'q' })).rejects.toThrow(
      'the assistant refused (cyber)',
    );
  });

  it('propagates a missing-rules error before any call', async () => {
    await expect(askRulesAssistant(client, { slug: 'no-such-game', message: 'q' })).rejects.toThrow(/ENOENT/);
    expect(sdk.requests).toHaveLength(0);
  });
});
