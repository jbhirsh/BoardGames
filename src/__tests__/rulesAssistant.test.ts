// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import {
  assembleRulesText,
  buildMessages,
  loadClaude,
  streamRulesAnswer,
  RULES_ASSISTANT_MODEL,
  RULES_ASSISTANT_SYSTEM_INSTRUCTION,
  rulebookHeader,
  firstRulebookHeader,
  NoRulesText,
  type RulesTextReader,
  otherRulebooksNote,
  type AnswerChunk,
} from '../../api/_lib/rulesAssistant';
import { readerOf } from './helpers/rulesReader';

/** A stream event as the SDK yields it, by the fields streamRulesAnswer reads. */
type Event = Record<string, unknown>;

const start = (input: number, cacheWrite: number | null = 0, cacheRead: number | null = 0): Event => ({
  type: 'message_start',
  message: {
    usage: {
      input_tokens: input,
      cache_creation_input_tokens: cacheWrite,
      cache_read_input_tokens: cacheRead,
      output_tokens: 1,
    },
  },
});
const thinking: Event = { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '' } };
const text = (t: string): Event => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } });
const end = (stop: string, output: number, category: string | null = null): Event => ({
  type: 'message_delta',
  delta: { stop_reason: stop, stop_details: category === null ? null : { type: 'refusal', category } },
  usage: {
    input_tokens: null,
    cache_creation_input_tokens: null,
    cache_read_input_tokens: null,
    output_tokens: output,
  },
});

/** A client whose messages.stream plays `events`, recording what it was asked and whether it was aborted. */
function fakeClient(events: Event[], opts: { failOnResponse?: Error } = {}) {
  const abort = vi.fn();
  const stream = vi.fn((params: unknown, options: unknown) => {
    void params;
    void options;
    return {
      withResponse: () => (opts.failOnResponse ? Promise.reject(opts.failOnResponse) : Promise.resolve({})),
      abort,
      async *[Symbol.asyncIterator]() {
        yield* events;
      },
    };
  });
  return { client: { messages: { stream } } as unknown as Anthropic, stream, abort };
}

async function collect(chunks: AsyncIterable<AnswerChunk>): Promise<AnswerChunk[]> {
  const all: AnswerChunk[] = [];
  for await (const chunk of chunks) all.push(chunk);
  return all;
}

describe('buildMessages', () => {
  it('puts the rules text first as a cache breakpoint, maps history in order with roles, and appends the message last', () => {
    expect(
      buildMessages(
        'RULES TEXT',
        [
          { role: 'user', content: 'first question' },
          { role: 'model', content: 'first answer' },
        ],
        'second question',
      ),
    ).toEqual([
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'Here are the complete rules for the game:\n\nRULES TEXT',
            cache_control: { type: 'ephemeral' },
          },
        ],
      },
      { role: 'user', content: 'first question' },
      { role: 'assistant', content: 'first answer' },
      { role: 'user', content: 'second question' },
    ]);
  });

  it('builds just rules text plus message when history is undefined', () => {
    expect(buildMessages('RULES TEXT', undefined, 'the question')).toEqual([
      expect.objectContaining({ role: 'user' }),
      { role: 'user', content: 'the question' },
    ]);
  });

  it('leaves out a history entry with no text, which the API refuses', () => {
    const messages = buildMessages(
      'R',
      [
        { role: 'user', content: '' },
        { role: 'model', content: '  \n' },
        { role: 'user', content: 'kept' },
      ],
      'q',
    );
    expect(messages.slice(1)).toEqual([
      { role: 'user', content: 'kept' },
      { role: 'user', content: 'q' },
    ]);
  });
});

const DECK = {
  deck: 'DECK',
  'deck.speed': 'SPEED',
  'deck.euchre': 'EUCHRE',
  // A different game that shares the prefix.
  'deck-builder': 'OTHER GAME',
};

describe('rulebook headers', () => {
  it("names each rulebook in its header and says how it relates to the game's own", () => {
    expect(rulebookHeader('cities-and-knights')).toBe(
      '\n\n=== Next rulebook: Cities And Knights. It goes with the game above; where it differs, say which rulebook a rule comes from. ===\n\n',
    );
    expect(rulebookHeader('5-6-player-extension')).toContain('Next rulebook: 5 6 Player Extension.');
    // The game's own, by the name a citation of it uses.
    expect(firstRulebookHeader('ticket-to-ride')).toBe('=== First rulebook: Ticket To Ride. ===\n\n');
  });
});

describe('otherRulebooksNote', () => {
  it('names the rulebooks left out and asks the assistant to point to them', () => {
    expect(otherRulebooksNote([])).toBe('');
    const one = otherRulebooksNote(['5-6-player-extension']);
    expect(one).toContain("this game's other rulebook, 5 6 Player Extension.");
    expect(one).toContain('say which rulebook covers it');
    expect(otherRulebooksNote(['a-b', 'c', 'd'])).toContain('other rulebooks, A B, C and D.');
  });
});

describe('assembleRulesText', () => {
  it("is the game's own rules, then the names of the rulebooks it did not read", async () => {
    const { reader } = readerOf(DECK);
    expect(await assembleRulesText(reader, 'deck-builder')).toBe('OTHER GAME');
    expect(await assembleRulesText(reader, 'deck')).toBe('DECK' + otherRulebooksNote(['euchre', 'speed']));
  });

  it("follows the game's own rules with the named parts, in the order asked, each headed", async () => {
    const { reader } = readerOf(DECK);
    expect(await assembleRulesText(reader, 'deck', ['speed', 'euchre'])).toBe(
      `${firstRulebookHeader('deck')}DECK${rulebookHeader('speed')}SPEED${rulebookHeader('euchre')}EUCHRE`,
    );
    expect(await assembleRulesText(reader, 'deck', ['speed'])).toBe(
      `${firstRulebookHeader('deck')}DECK${rulebookHeader('speed')}SPEED` + otherRulebooksNote(['euchre']),
    );
  });

  it('skips a part with no text, as a stale page may ask for one, and never reads another game', async () => {
    const { reader } = readerOf(DECK);
    expect(await assembleRulesText(reader, 'deck', ['euchre', 'mahjong'])).toBe(
      `${firstRulebookHeader('deck')}DECK${rulebookHeader('euchre')}EUCHRE` + otherRulebooksNote(['speed']),
    );
    expect(await assembleRulesText(reader, 'deck', ['../deck-builder'])).toBe(
      'DECK' + otherRulebooksNote(['euchre', 'speed']),
    );
  });

  it('asks the reader once for the rows it needs and once for the parts, together', async () => {
    const { reader, asked } = readerOf(DECK);
    await assembleRulesText(reader, 'deck', ['speed']);
    expect(asked).toEqual({ texts: [['deck', 'deck.speed']], parts: ['deck'] });
  });

  it('throws NoRulesText when the game has none, and what the reader throws when the database fails', async () => {
    await expect(assembleRulesText(readerOf(DECK).reader, 'no-such-game')).rejects.toThrow(NoRulesText);
    // Another game's text is not this game's.
    await expect(assembleRulesText(readerOf({ 'deck.speed': 'x' }).reader, 'deck')).rejects.toBeInstanceOf(NoRulesText);
    const failing: RulesTextReader = {
      texts: () => Promise.reject(new Error('database is down')),
      partsOf: () => Promise.resolve([]),
    };
    await expect(assembleRulesText(failing, 'deck')).rejects.toThrow('database is down');
    await expect(assembleRulesText(failing, 'deck')).rejects.not.toBeInstanceOf(NoRulesText);
  });
});

describe('streamRulesAnswer', () => {
  it('sends the production request: the model, the system instruction, low effort and the messages', async () => {
    const { client, stream } = fakeClient([]);
    await collect(
      await streamRulesAnswer(client, {
        rulesText: 'RULES TEXT',
        message: 'the question',
        history: [{ role: 'user', content: 'earlier' }],
      }),
    );

    expect(RULES_ASSISTANT_MODEL).toBe('claude-haiku-5-5');
    expect(stream).toHaveBeenCalledWith(
      {
        model: RULES_ASSISTANT_MODEL,
        max_tokens: 4096,
        system: RULES_ASSISTANT_SYSTEM_INSTRUCTION,
        output_config: { effort: 'low' },
        messages: buildMessages('RULES TEXT', [{ role: 'user', content: 'earlier' }], 'the question'),
      },
      {},
    );
  });

  it('bounds the call with a timeout and an abort signal only when given a timeout', async () => {
    const { client, stream } = fakeClient([]);
    await streamRulesAnswer(client, { rulesText: 'R', message: 'q', timeoutMs: 30_000 });
    const options = stream.mock.calls[0][1] as { timeout: number; signal: AbortSignal };
    expect(options.timeout).toBe(30_000);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.signal.aborted).toBe(false);
  });

  it('yields the text as it is written, with the usage at the start and the end and the stop reason', async () => {
    const { client } = fakeClient([
      start(1000, 200, 50),
      thinking,
      text('Seven '),
      text('cards.'),
      end('end_turn', 30),
    ]);

    expect(await collect(await streamRulesAnswer(client, { rulesText: 'R', message: 'q' }))).toEqual([
      { usage: { input: 1000, cacheWrite: 200, cacheRead: 50, output: 1 } },
      { text: 'Seven ' },
      { text: 'cards.' },
      { usage: { input: 1000, cacheWrite: 200, cacheRead: 50, output: 30 }, stop: 'end_turn', refusal: null },
    ]);
  });

  it("reads a missing cache count as none, and a refusal's category", async () => {
    const { client } = fakeClient([start(10, null, null), end('refusal', 3, 'cyber')]);
    expect(await collect(await streamRulesAnswer(client, { rulesText: 'R', message: 'q' }))).toEqual([
      { usage: { input: 10, cacheWrite: 0, cacheRead: 0, output: 1 } },
      { usage: { input: 10, cacheWrite: 0, cacheRead: 0, output: 3 }, stop: 'refusal', refusal: 'cyber' },
    ]);
  });

  it('throws when the API refuses the request itself, before any chunk', async () => {
    const overloaded = Object.assign(new Error('overloaded'), { status: 529 });
    const { client } = fakeClient([], { failOnResponse: overloaded });
    await expect(streamRulesAnswer(client, { rulesText: 'R', message: 'q' })).rejects.toBe(overloaded);
  });

  it("takes the stream's events before its response arrives, as it hands events only to an iterator that exists", async () => {
    const order: string[] = [];
    const client = {
      messages: {
        stream: () => ({
          withResponse: () => {
            order.push('response');
            return Promise.resolve({});
          },
          abort: () => {},
          [Symbol.asyncIterator]() {
            order.push('iterator');
            return (async function* () {})();
          },
        }),
      },
    } as unknown as Anthropic;
    await streamRulesAnswer(client, { rulesText: 'R', message: 'q' });
    expect(order).toEqual(['iterator', 'response']);
  });

  it('aborts the request when the reader stops early', async () => {
    const { client, abort } = fakeClient([start(10), text('a'), text('b'), end('end_turn', 2)]);
    const chunks = await streamRulesAnswer(client, { rulesText: 'R', message: 'q' });
    await chunks.next();
    await chunks.next();
    expect(abort).not.toHaveBeenCalled();
    await chunks.return(undefined);
    expect(abort).toHaveBeenCalledOnce();
  });
});

describe('loadClaude', () => {
  it("loads the Anthropic SDK's client", async () => {
    const sdk = await loadClaude();
    expect(typeof sdk.default).toBe('function');
  });
});
