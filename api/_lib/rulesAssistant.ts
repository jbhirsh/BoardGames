// The assistant's question pipeline, apart from chat.ts so the eval runs it under plain Node.
// So it imports only types (no database or Sentry).
//
// The caller builds the client (SDK retries off, CLAUDE_MAX_RETRIES), retries, and passes a
// RulesTextReader (rulesText.ts) (#384).

import type Anthropic from '@anthropic-ai/sdk';
import type { MessageParam, MessageStreamEvent } from '@anthropic-ai/sdk/resources/messages';
import type { TokenUsage } from './spend.js';

/** Model used for every rules-assistant call (#339). Its rates are in _lib/spend.ts. */
export const RULES_ASSISTANT_MODEL = 'claude-sonnet-5-6';

/** An answer's intended tokens (about 700 words); chat.ts's MAX_HISTORY_CONTENT is sized from it. */
export const RULES_ANSWER_TOKENS = 1024;

// The output cap. Sonnet 5.6's adaptive thinking counts against max_tokens, so this leaves room.
// The spend limit bounds cost. Applies to production and eval alike.
export const RULES_ASSISTANT_MAX_TOKENS = 4096;

/** System instruction sent with every rules-assistant request. */
export const RULES_ASSISTANT_SYSTEM_INSTRUCTION =
  "You are a helpful board game rules assistant. Answer questions based only on the provided rules text. If the rules don't cover the question, say so. Keep answers concise and friendly, with at most 20 words in a sentence. " +
  // Pages are marked [Page N] (scripts/extract-rules-text.mjs) and linked "(p. N)". Printed
  // numbers can differ from the PDF's, so use only the marker.
  'Each page of a rulebook begins with a [Page N] marker. After each rule you give, cite the page it is on as (p. N), ' +
  'taking N from the nearest [Page N] marker above it, never from a page number printed in the text. ' +
  "When the rules text holds more than one rulebook, each opens with a === line naming it; then put the rulebook's name before the page " +
  'in every citation, as that line names it: (Catan p. N), (Cities And Knights p. N). ' +
  "Cite nothing for something the rules don't say.";

/** An earlier turn as the rules page sends it: `model` is the assistant's (the name the API's schema keeps). */
export interface ChatHistoryEntry {
  role: 'user' | 'model';
  content: string;
}

/** A rulebook's name from its part: "Cities And Knights" from cities-and-knights. */
function rulebookName(part: string): string {
  return part.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Heads the game's own rulebook when others follow, so each citation says which PDF to open.
 * A deck's games all start on page 1.
 */
export function firstRulebookHeader(slug: string): string {
  return `=== First rulebook: ${rulebookName(slug)}. ===\n\n`;
}

/** Heads each further rulebook by part, so rules don't blur (Catan wins at 10, Cities & Knights 13). */
export function rulebookHeader(part: string): string {
  return `\n\n=== Next rulebook: ${rulebookName(part)}. It goes with the game above; where it differs, say which rulebook a rule comes from. ===\n\n`;
}

/**
 * Where the rulebooks' text is read from: the database's `rulebook_text`
 * table (api/_db/rulesText.ts), or a fake in a test. A rulebook's key is its
 * game's id, or `<game>.<part>` for a further one.
 */
export interface RulesTextReader {
  /** The text of each of `keys` that has some, by key; a key with none is left out. */
  texts(keys: string[]): Promise<Map<string, string>>;
  /** The parts of a game's further rulebooks that have text: `cities-and-knights` for the key `catan.cities-and-knights`. */
  partsOf(slug: string): Promise<string[]>;
}

/** No rules text: the chat's one 404, unlike a database error. */
export class NoRulesText extends Error {
  constructor(slug: string) {
    super(`no rules text for ${slug}`);
    this.name = 'NoRulesText';
  }
}

/**
 * Names the rulebooks not given (their text would crowd the answer), so such questions get
 * pointed to their tab. Empty if none.
 */
export function otherRulebooksNote(parts: string[]): string {
  if (parts.length === 0) return '';
  const names = parts.map(rulebookName);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return (
    `\n\n=== Not included above: this game's other ${names.length === 1 ? 'rulebook' : 'rulebooks'}, ${list}. ` +
    'If a question is about one of them, or its answer is probably in one, say which rulebook covers it ' +
    "so the player can open it, rather than saying the rules don't cover it. ==="
  );
}

/**
 * The game's text, named parts' rulebooks, then unread names. More parts isn't better. Chat and
 * eval share it. Throws NoRulesText without the game's own; database errors propagate.
 */
export async function assembleRulesText(read: RulesTextReader, slug: string, parts: string[] = []): Promise<string> {
  const [texts, available] = await Promise.all([
    read.texts([slug, ...parts.map((part) => `${slug}.${part}`)]),
    read.partsOf(slug),
  ]);
  const own = texts.get(slug);
  if (own === undefined) throw new NoRulesText(slug);
  let more = '';
  for (const part of parts) {
    const text = texts.get(`${slug}.${part}`);
    if (text !== undefined) more += rulebookHeader(part) + text;
  }
  const rules = more === '' ? own : firstRulebookHeader(slug) + own + more;
  return rules + otherRulebooksNote(available.filter((part) => !parts.includes(part)).sort());
}

/**
 * Rules text first (cache breakpoint, cheap follow-ups), history, question. Empty history
 * entries are dropped, as the API refuses them; `model` turns are the assistant's.
 */
export function buildMessages(
  rulesText: string,
  history: ChatHistoryEntry[] | undefined,
  message: string,
): MessageParam[] {
  const messages: MessageParam[] = [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'Here are the complete rules for the game:\n\n' + rulesText,
          cache_control: { type: 'ephemeral' },
        },
      ],
    },
  ];
  for (const entry of history ?? []) {
    if (entry.content.trim() === '') continue;
    messages.push({ role: entry.role === 'model' ? 'assistant' : 'user', content: entry.content });
  }
  messages.push({ role: 'user', content: message });
  return messages;
}

/** A streamed piece: text, or usage and stop reason. Usage comes at start too, so early stops still count input. */
export interface AnswerChunk {
  text?: string;
  usage?: TokenUsage;
  /** The API's stop_reason ('end_turn', 'max_tokens', 'refusal', …), on the last chunk. */
  stop?: string;
  /** A refusal's category (stop_details.category), when the API gave one. */
  refusal?: string | null;
}

export interface StreamRulesAnswerOptions {
  rulesText: string;
  message: string;
  history?: ChatHistoryEntry[];
  /** Abandons the call, streamed reply included, after this long; omitted, it waits indefinitely. */
  timeoutMs?: number;
}

/** Loads the SDK lazily, as cold starts shouldn't compile it (#385). api/_api.ts times it as `claude.load`. */
export function loadClaude(): Promise<typeof import('@anthropic-ai/sdk')> {
  return import('@anthropic-ai/sdk');
}

/** The usage a stream event reports, over what was known before it. */
function usageFrom(event: MessageStreamEvent, known: TokenUsage): TokenUsage {
  if (event.type === 'message_start') {
    const u = event.message.usage;
    return {
      input: u.input_tokens,
      cacheWrite: u.cache_creation_input_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0,
      output: u.output_tokens,
    };
  }
  if (event.type === 'message_delta') {
    const u = event.usage;
    return {
      input: u.input_tokens ?? known.input,
      cacheWrite: u.cache_creation_input_tokens ?? known.cacheWrite,
      cacheRead: u.cache_read_input_tokens ?? known.cacheRead,
      output: u.output_tokens,
    };
  }
  return known;
}

/**
 * Builds the prompt and calls `client`. Resolves once the API accepts (refusals throw here) to
 * the answer's chunks. Stopping early aborts.
 */
export async function streamRulesAnswer(
  client: Anthropic,
  options: StreamRulesAnswerOptions,
): Promise<AsyncGenerator<AnswerChunk>> {
  const stream = client.messages.stream(
    {
      model: RULES_ASSISTANT_MODEL,
      max_tokens: RULES_ASSISTANT_MAX_TOKENS,
      system: RULES_ASSISTANT_SYSTEM_INSTRUCTION,
      messages: buildMessages(options.rulesText, options.history, options.message),
    },
    options.timeoutMs !== undefined
      ? { timeout: options.timeoutMs, signal: AbortSignal.timeout(options.timeoutMs) }
      : {},
  );
  // Take the iterator before the response: message_start can arrive with the headers, and events
  // go only to an existing iterator.
  const events = stream[Symbol.asyncIterator]();
  await stream.withResponse();
  return (async function* () {
    let usage: TokenUsage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    try {
      for (let next = await events.next(); !next.done; next = await events.next()) {
        const event = next.value;
        usage = usageFrom(event, usage);
        if (event.type === 'message_start') yield { usage };
        else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta')
          yield { text: event.delta.text };
        else if (event.type === 'message_delta') {
          yield {
            usage,
            stop: event.delta.stop_reason ?? undefined,
            refusal: event.delta.stop_details?.category ?? null,
          };
        }
      }
    } finally {
      // The reader went away before the end: stop the request too.
      stream.abort();
    }
  })();
}
