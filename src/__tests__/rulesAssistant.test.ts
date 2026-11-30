import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  askRulesAssistant,
  assembleRulesText,
  buildContents,
  streamRulesAnswer,
  RULES_ASSISTANT_MODEL,
  RULES_ASSISTANT_SYSTEM_INSTRUCTION,
  RULES_ASSISTANT_MAX_OUTPUT_TOKENS,
  rulebookHeader,
  firstRulebookHeader,
  NoRulesText,
  type RulesTextReader,
  otherRulebooksNote,
} from '../../api/_lib/rulesAssistant';

const mocks = vi.hoisted(() => ({
  generateContentStream: vi.fn(),
  constructorCalls: [] as unknown[],
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContentStream: mocks.generateContentStream };
    constructor(options: unknown) {
      mocks.constructorCalls.push(options);
    }
  },
}));

async function* fakeStream(...texts: Array<string | undefined>) {
  for (const text of texts) {
    yield { text };
  }
}

/** The parts of a Gemini request these tests read. */
interface SentRequest {
  model: string;
  config: { abortSignal: AbortSignal; [setting: string]: unknown };
  contents: { role?: string; parts: { text: string }[] }[];
}

function lastRequest(): SentRequest {
  const [request]: unknown[] = mocks.generateContentStream.mock.calls.at(-1) ?? [];
  return request as SentRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.constructorCalls.length = 0;
});

describe('buildContents', () => {
  it('puts the rules text first, maps history in order with roles, and appends the message last', () => {
    const contents = buildContents(
      'RULES TEXT',
      [
        { role: 'user', content: 'first question' },
        { role: 'model', content: 'first answer' },
      ],
      'second question',
    );
    expect(contents).toEqual([
      { role: 'user', parts: [{ text: 'Here are the complete rules for the game:\n\nRULES TEXT' }] },
      { role: 'user', parts: [{ text: 'first question' }] },
      { role: 'model', parts: [{ text: 'first answer' }] },
      { role: 'user', parts: [{ text: 'second question' }] },
    ]);
  });

  it('builds just rules text plus message when history is undefined', () => {
    const contents = buildContents('RULES TEXT', undefined, 'the question');
    expect(contents).toEqual([
      { role: 'user', parts: [{ text: 'Here are the complete rules for the game:\n\nRULES TEXT' }] },
      { role: 'user', parts: [{ text: 'the question' }] },
    ]);
  });
});

/**
 * A reader over made-up rows (key to text), which counts the questions it is
 * asked: the database's, in memory.
 */
function readerOf(rows: Record<string, string>) {
  const asked = { texts: [] as string[][], parts: [] as string[] };
  const reader: RulesTextReader = {
    texts: async (keys) => {
      asked.texts.push(keys);
      return new Map(keys.flatMap((key) => (key in rows ? [[key, rows[key]] as const] : [])));
    },
    partsOf: async (slug) => {
      asked.parts.push(slug);
      return Object.keys(rows)
        .filter((key) => key.startsWith(`${slug}.`))
        .map((key) => key.slice(slug.length + 1));
    },
  };
  return { reader, asked };
}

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
  it('sends the production payload: api key, model, system instruction, and contents', async () => {
    const stream = fakeStream('hi');
    mocks.generateContentStream.mockResolvedValue(stream);

    const result = await streamRulesAnswer({
      rulesText: 'RULES TEXT',
      message: 'the question',
      history: [{ role: 'user', content: 'earlier' }],
      apiKey: 'test-key',
    });

    expect(mocks.constructorCalls).toEqual([{ apiKey: 'test-key', apiVersion: 'v1beta' }]);
    expect(result).toBe(stream);
    const request = lastRequest();
    expect(request.model).toBe(RULES_ASSISTANT_MODEL);
    expect(request.config.systemInstruction).toBe(RULES_ASSISTANT_SYSTEM_INSTRUCTION);
    expect(request.contents).toEqual(
      buildContents('RULES TEXT', [{ role: 'user', content: 'earlier' }], 'the question'),
    );
  });

  it('caps output tokens by default and omits temperature when not provided', async () => {
    mocks.generateContentStream.mockResolvedValue(fakeStream());
    await streamRulesAnswer({ rulesText: 'RULES TEXT', message: 'q', apiKey: 'test-key' });
    const request = lastRequest();
    expect(request.config.maxOutputTokens).toBe(RULES_ASSISTANT_MAX_OUTPUT_TOKENS);
    expect('temperature' in request.config).toBe(false);
  });

  it('bounds the call with an abort signal only when given a timeout', async () => {
    mocks.generateContentStream.mockResolvedValue(fakeStream());
    await streamRulesAnswer({ rulesText: 'RULES TEXT', message: 'q', apiKey: 'test-key', timeoutMs: 30_000 });
    const signal = lastRequest().config.abortSignal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
    await streamRulesAnswer({ rulesText: 'RULES TEXT', message: 'q', apiKey: 'test-key' });
    expect('abortSignal' in lastRequest().config).toBe(false);
  });

  it('forwards temperature 0 and an explicit maxOutputTokens when provided', async () => {
    mocks.generateContentStream.mockResolvedValue(fakeStream());
    await streamRulesAnswer({
      rulesText: 'RULES TEXT',
      message: 'q',
      apiKey: 'test-key',
      temperature: 0,
      maxOutputTokens: 256,
    });
    expect(lastRequest().config).toEqual({
      systemInstruction: RULES_ASSISTANT_SYSTEM_INSTRUCTION,
      maxOutputTokens: 256,
      temperature: 0,
    });
  });
});

describe('streamRulesAnswer, instrumented', () => {
  it("calls Gemini through the client `instrument` hands back, given Gemini's own client", async () => {
    const stream = fakeStream('traced');
    const traced = { models: { generateContentStream: vi.fn(async () => stream) } };
    const instrument = vi.fn(() => traced as never);
    mocks.generateContentStream.mockClear();
    expect(await streamRulesAnswer({ rulesText: 'R', message: 'q', apiKey: 'k', instrument })).toBe(stream);
    expect(instrument).toHaveBeenCalledOnce();
    expect(instrument.mock.calls[0]).toEqual([expect.objectContaining({ models: expect.any(Object) as unknown })]);
    expect(traced.models.generateContentStream).toHaveBeenCalledOnce();
    expect(mocks.generateContentStream).not.toHaveBeenCalled();
  });
});

describe('askRulesAssistant', () => {
  it('loads the rules text, streams at the given temperature, and concatenates chunk text', async () => {
    mocks.generateContentStream.mockResolvedValue(fakeStream('Seven ', undefined, 'cards', '', '.'));

    const answer = await askRulesAssistant({
      slug: 'uno',
      reader: readerOf({ uno: 'UNO RULES' }).reader,
      message: 'How many cards is each player dealt?',
      apiKey: 'test-key',
      temperature: 0,
    });

    expect(answer).toBe('Seven cards.');
    const request = lastRequest();
    expect(request.model).toBe(RULES_ASSISTANT_MODEL);
    expect(request.config.temperature).toBe(0);
    const grounding = request.contents[0].parts[0].text;
    expect(grounding).toBe('Here are the complete rules for the game:\n\nUNO RULES');
    expect(request.contents.at(-1)).toEqual({
      role: 'user',
      parts: [{ text: 'How many cards is each player dealt?' }],
    });
  });

  it("reads the named parts with the game's own rules", async () => {
    mocks.generateContentStream.mockResolvedValue(fakeStream('Three.'));
    await askRulesAssistant({
      reader: readerOf({ 'ticket-to-ride': 'BASE', 'ticket-to-ride.europe': 'EUROPE' }).reader,
      slug: 'ticket-to-ride',
      parts: ['europe'],
      message: 'Stations?',
      apiKey: 'k',
      temperature: 0,
    });
    expect(lastRequest().contents[0].parts[0].text).toBe(
      'Here are the complete rules for the game:\n\n' +
        `${firstRulebookHeader('ticket-to-ride')}BASE${rulebookHeader('europe')}EUROPE`,
    );
  });

  it('names the rulebooks it was not given after the ones it reads', async () => {
    mocks.generateContentStream.mockResolvedValue(fakeStream('Use the extension.'));
    await askRulesAssistant({
      reader: readerOf({ catan: 'CATAN', 'catan.5-6-player-extension': 'X', 'catan.cities-and-knights': 'Y' }).reader,
      slug: 'catan',
      message: 'Five players?',
      apiKey: 'k',
      temperature: 0,
    });
    expect(lastRequest().contents[0].parts[0].text).toBe(
      'Here are the complete rules for the game:\n\nCATAN' +
        otherRulebooksNote(['5-6-player-extension', 'cities-and-knights']),
    );
  });

  it('propagates a missing-rules error before any Gemini call', async () => {
    await expect(
      askRulesAssistant({ slug: 'no-such-game', reader: readerOf({}).reader, message: 'q', apiKey: 'test-key' }),
    ).rejects.toThrow(NoRulesText);
    expect(mocks.generateContentStream).not.toHaveBeenCalled();
  });
});
