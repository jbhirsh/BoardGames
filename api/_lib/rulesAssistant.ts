// Core ask-a-question pipeline for the AI rules assistant, extracted from
// api/_resolvers/chat.ts so it can be called from plain Node (e.g. the eval harness in
// eval/run-eval.ts) without going through HTTP. Files under api/_lib are not
// exposed as Vercel endpoints (underscore-prefixed paths are ignored).
//
// Node runs the eval's TypeScript as it is, which doesn't rewrite a `.js`
// import to its `.ts` file, so this file imports no module of its own but
// types. The caller builds the Anthropic client (api/_api.ts traces it, the
// eval doesn't), with the SDK's retries off (CLAUDE_MAX_RETRIES,
// api/_lib/claude.ts), and retries itself.

import type Anthropic from '@anthropic-ai/sdk';
import type { MessageParam, MessageStreamEvent } from '@anthropic-ai/sdk/resources/messages';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import type { TokenUsage } from './spend.js';

/** Model used for every rules-assistant call (#339). */
export const RULES_ASSISTANT_MODEL = 'claude-haiku-5-5';

/**
 * How long an answer is meant to be, in tokens: about 700 words, ample for a
 * rules answer (the prompt asks for concise ones). The chat's history check
 * is sized from it (MAX_HISTORY_CONTENT in _resolvers/chat.ts).
 */
export const RULES_ANSWER_TOKENS = 1024;

// The request's output cap. Haiku 5.5 thinks before it answers (adaptive
// thinking, its default), and the thinking counts against max_tokens, so the
// cap leaves it room above the answer's own length; the chat's spend limit,
// not this, bounds what a day of answers costs. Applied to production and
// the eval alike.
export const RULES_ASSISTANT_MAX_TOKENS = 4096;

/** System instruction sent with every rules-assistant request. */
export const RULES_ASSISTANT_SYSTEM_INSTRUCTION =
  "You are a helpful board game rules assistant. Answer questions based only on the provided rules text. If the rules don't cover the question, say so. Keep answers concise and friendly. " +
  // The rules text marks each page with [Page N] (scripts/extract-rules-text.mjs),
  // so a player can show the doubter at the table; the chat links "(p. N)" to
  // that page of the PDF. A number printed on the page itself can differ from
  // the PDF's, so only the marker's will do.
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
 * Heads the game's own rulebook when others follow it, named from the slug,
 * so every rulebook the model cites by name has one: a citation must say
 * which PDF to open (a deck's games are all on their page 1).
 */
export function firstRulebookHeader(slug: string): string {
  return `=== First rulebook: ${rulebookName(slug)}. ===\n\n`;
}

/**
 * Heads each rulebook after the game's own, named from its part ("Cities and
 * Knights" from cities-and-knights), so the model can tell whose rule is
 * whose: Catan wins at 10 points, Cities & Knights at 13.
 */
export function rulebookHeader(part: string): string {
  return `\n\n=== Next rulebook: ${rulebookName(part)}. It goes with the game above; where it differs, say which rulebook a rule comes from. ===\n\n`;
}

/**
 * Loads the grounding rules text for a game slug from rules-text/ (bundled
 * into the chat function via vercel.json includeFiles), followed by the
 * rulebooks of any games inside it that the caller names: a game keeps each
 * one's rules beside its own as <slug>.<part>.txt. The caller picks them
 * because more is not better: Catan with both expansions is two and a half
 * times its own rules, and the model spends its answer budget reconciling
 * rules that don't apply. A part with no file is skipped. Throws when no
 * rules text exists for the slug; callers map that to their own error
 * handling.
 */
export function loadRulesText(slug: string, parts: string[] = []): string {
  const dir = join(process.cwd(), 'rules-text');
  // Only names from the directory's own listing ever reach a path, so the
  // slug and parts (request input, already shape-checked by SLUG_RE in
  // _resolvers/chat.ts) are compared against file names and never joined into one.
  const files = readdirSync(dir);
  const own = files.find((f) => f === slug + '.txt');
  if (!own) throw new Error(`ENOENT: no rules text for ${slug}`);
  const read = (f: string) => readFileSync(join(dir, f), 'utf-8');
  let more = '';
  for (const part of parts) {
    const file = files.find((f) => f === `${slug}.${part}.txt`);
    if (file) more += rulebookHeader(part) + read(file);
  }
  return more === '' ? read(own) : firstRulebookHeader(slug) + read(own) + more;
}

/**
 * The game's rulebooks the assistant was not sent: every <slug>.<part>.txt
 * beside the game's own whose part is not among the ones read, in file
 * order. Taken from the directory, not the request, so it adds no input.
 */
export function otherRulebooks(slug: string, parts: string[] = []): string[] {
  const prefix = `${slug}.`;
  return readdirSync(join(process.cwd(), 'rules-text'))
    .filter((f) => f.startsWith(prefix) && f.endsWith('.txt'))
    .map((f) => f.slice(prefix.length, -'.txt'.length))
    .filter((part) => part !== '' && !parts.includes(part))
    .sort();
}

/**
 * Tells the assistant which of the game's rulebooks it was not given, by
 * name only (their text would crowd out the answer), so a question that
 * belongs to one gets pointed there ("that's in the 5 6 Player Extension")
 * rather than "the rules don't cover it". The rules page links a tab the
 * answer names. Empty when there are none.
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
 * Everything the assistant is told about a game's rules: the rulebooks it
 * reads (loadRulesText) and then the names of the ones it doesn't. Chat and
 * the eval harness both send this, so the eval grades the prompt production
 * uses. Throws, as loadRulesText does, when the game has no rules text.
 */
export function assembleRulesText(slug: string, parts?: string[]): string {
  return loadRulesText(slug, parts) + otherRulebooksNote(otherRulebooks(slug, parts));
}

/**
 * Builds the conversation: the rules text first, its end a cache breakpoint
 * (a follow-up within five minutes reads it from cache at a tenth of the
 * price), then the history, then the new question. A history entry with no
 * text is left out, as the API refuses an empty text block; the page's
 * `model` turns are the assistant's.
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

/**
 * One piece of a streamed answer: some text, or what the stream has said so
 * far about the tokens it used and why it stopped. The usage arrives at the
 * start (the input) and again at the end (the output), so a reader that
 * stops early still has the input to count.
 */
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

/**
 * Loads the Anthropic SDK. Only a chat uses it, so it's a chunk of its own
 * that a cold start doesn't compile (#385, vite.config.ts's LAZY_PACKAGES);
 * Node keeps it once loaded. The API times the first load as `claude.load`
 * (api/_api.ts), as this file stays free of Sentry.
 */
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
 * Prompt construction and the Claude call on `client`. Resolves once the
 * API has answered the request (so a refusal of the request itself throws
 * here), to the answer's chunks: its text as it is written, and its usage
 * and stop reason (AnswerChunk). Stopping early aborts the request.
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
      // Low effort: a short think before the first word, as the chat is read live.
      output_config: { effort: 'low' },
      messages: buildMessages(options.rulesText, options.history, options.message),
    },
    options.timeoutMs !== undefined
      ? { timeout: options.timeoutMs, signal: AbortSignal.timeout(options.timeoutMs) }
      : {},
  );
  // The stream hands its events only to an iterator that exists when they
  // arrive, so take it before the response does: message_start can come in
  // the same read as the headers.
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
