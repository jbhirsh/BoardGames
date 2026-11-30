import { describe, it, expect, vi } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type Anthropic from '@anthropic-ai/sdk';
import {
  assembleRulesText,
  buildMessages,
  loadClaude,
  loadRulesText,
  streamRulesAnswer,
  RULES_ASSISTANT_MODEL,
  RULES_ASSISTANT_SYSTEM_INSTRUCTION,
  rulebookHeader,
  firstRulebookHeader,
  otherRulebooks,
  otherRulebooksNote,
  type AnswerChunk,
} from '../../api/_lib/rulesAssistant';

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

describe('loadRulesText', () => {
  it('reads rules-text/<slug>.txt relative to the working directory', () => {
    const text = loadRulesText('uno');
    expect(text).toBe(readFileSync(join(process.cwd(), 'rules-text', 'uno.txt'), 'utf-8'));
    expect(text.length).toBeGreaterThan(0);
  });

  it('throws when no rules text exists for the slug', () => {
    expect(() => loadRulesText('no-such-game')).toThrow(/ENOENT/);
  });

  it("follows a game's own rules with the named games inside it, in the order asked", () => {
    const root = mkdtempSync(join(tmpdir(), 'rules-'));
    mkdirSync(join(root, 'rules-text'));
    const files: Record<string, string> = {
      'deck.txt': 'DECK',
      'deck.speed.txt': 'SPEED',
      'deck.euchre.txt': 'EUCHRE',
      // A different game that shares the prefix, and a stray non-text file.
      'deck-builder.txt': 'OTHER GAME',
      'deck.notes.md': 'NOT RULES',
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'rules-text', name), text);
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    try {
      expect(loadRulesText('deck')).toBe('DECK');
      // The game's own rulebook is named only when another follows it.
      expect(loadRulesText('deck', ['speed', 'euchre'])).toBe(
        `${firstRulebookHeader('deck')}DECK${rulebookHeader('speed')}SPEED${rulebookHeader('euchre')}EUCHRE`,
      );
      // A part with no file (a stale page) is skipped, not an error.
      expect(loadRulesText('deck', ['euchre', 'mahjong'])).toBe(
        `${firstRulebookHeader('deck')}DECK${rulebookHeader('euchre')}EUCHRE`,
      );
      expect(loadRulesText('deck', ['mahjong'])).toBe('DECK');
      expect(loadRulesText('deck-builder')).toBe('OTHER GAME');
      expect(() => loadRulesText('deck', ['../deck-builder'])).not.toThrow();
      expect(loadRulesText('deck', ['../deck-builder'])).toBe('DECK');
    } finally {
      cwd.mockRestore();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reads the real Card Deck's game rulebooks when asked", () => {
    const parts = [
      'euchre',
      'spades',
      'hearts',
      'crazy-eights',
      'rummy',
      'president',
      'spoons',
      'egyptian-ratscrew',
      'speed',
      'golf',
      'go-fish',
      'klondike',
    ];
    const text = loadRulesText('card-deck', parts);
    expect(
      text.startsWith(
        firstRulebookHeader('card-deck') + readFileSync(join(process.cwd(), 'rules-text', 'card-deck.txt'), 'utf-8'),
      ),
    ).toBe(true);
    expect(text).toContain(readFileSync(join(process.cwd(), 'rules-text', 'card-deck.euchre.txt'), 'utf-8'));
    expect(text.split('=== Next rulebook:')).toHaveLength(13);
  });

  it("names each rulebook in its header and says how it relates to the game's own", () => {
    expect(rulebookHeader('cities-and-knights')).toBe(
      '\n\n=== Next rulebook: Cities And Knights. It goes with the game above; where it differs, say which rulebook a rule comes from. ===\n\n',
    );
    expect(rulebookHeader('5-6-player-extension')).toContain('Next rulebook: 5 6 Player Extension.');
    // The game's own, by the name a citation of it uses.
    expect(firstRulebookHeader('ticket-to-ride')).toBe('=== First rulebook: Ticket To Ride. ===\n\n');
  });
});

describe('otherRulebooks', () => {
  it("lists the game's rulebooks the assistant is not reading, from the directory", () => {
    const root = mkdtempSync(join(tmpdir(), 'rules-'));
    mkdirSync(join(root, 'rules-text'));
    for (const name of [
      'deck.txt',
      'deck.speed.txt',
      'deck.euchre.txt',
      'deck-builder.txt',
      'deck-builder.x.txt',
      'deck.notes.md',
    ]) {
      writeFileSync(join(root, 'rules-text', name), 'x');
    }
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    try {
      expect(otherRulebooks('deck')).toEqual(['euchre', 'speed']);
      expect(otherRulebooks('deck', ['speed'])).toEqual(['euchre']);
      expect(otherRulebooks('deck', ['speed', 'euchre'])).toEqual([]);
      expect(otherRulebooks('deck-builder')).toEqual(['x']);
    } finally {
      cwd.mockRestore();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("finds Catan's add-ons beside its own rules", () => {
    expect(otherRulebooks('catan')).toEqual(['5-6-player-extension', 'cities-and-knights']);
    expect(otherRulebooks('catan', ['cities-and-knights'])).toEqual(['5-6-player-extension']);
    expect(otherRulebooks('uno')).toEqual([]);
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
  it('reads the named parts, then names the rulebooks it left out', () => {
    expect(assembleRulesText('catan', ['cities-and-knights'])).toBe(
      loadRulesText('catan', ['cities-and-knights']) + otherRulebooksNote(['5-6-player-extension']),
    );
  });

  it("is just the game's own rules when it has no others", () => {
    expect(assembleRulesText('uno')).toBe(loadRulesText('uno'));
  });

  it('throws when the game has no rules text', () => {
    expect(() => assembleRulesText('no-such-game')).toThrow(/ENOENT/);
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
