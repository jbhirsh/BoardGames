// Core ask-a-question pipeline for the AI rules assistant, extracted from
// api/_resolvers/chat.ts so it can be called from plain Node (e.g. the eval harness in
// eval/run-eval.ts) without going through HTTP. Files under api/_lib are not
// exposed as Vercel endpoints (underscore-prefixed paths are ignored).
//
// The rulebooks' text is in the database (`rulebook_text`, #384), read
// through a RulesTextReader the caller passes in (api/_db/rulesText.ts): this
// module, which the eval loads with plain Node, imports neither the database
// nor Sentry.

import type { Content, GenerateContentResponse, GoogleGenAI } from '@google/genai';

/** Model used for every rules-assistant Gemini call. */
export const RULES_ASSISTANT_MODEL = 'gemini-2.5-flash';

// Answers are meant to be concise, and output tokens are the expensive side of
// the Gemini meter. Cap them so no single request (or abusive prompt) can run
// up an unbounded reply. ~1024 tokens is roughly 700 words — ample for a rules
// answer. Applied by default to production and eval alike.
export const RULES_ASSISTANT_MAX_OUTPUT_TOKENS = 1024;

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

/** The game has no rules text: the one failure the chat answers with a 404, as a database error is not one. */
export class NoRulesText extends Error {
  constructor(slug: string) {
    super(`no rules text for ${slug}`);
    this.name = 'NoRulesText';
  }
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
 * Everything the assistant is told about a game's rules: the game's own text,
 * followed by the rulebooks of any games inside it that the caller names (a
 * game keeps each one's rules beside its own as `<slug>.<part>`), then the
 * names of the ones it doesn't read. The caller picks the parts because more
 * is not better: Catan with both expansions is two and a half times its own
 * rules, and the model spends its answer budget reconciling rules that don't
 * apply. A part with no text is skipped. Chat and the eval harness both send
 * this, so the eval grades the prompt production uses. Throws NoRulesText
 * when the game has none of its own, and whatever the reader throws when the
 * database fails (which is not a missing game).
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

/** Builds the Gemini conversation: rules text first, then history, then the new question. */
export function buildContents(rulesText: string, history: ChatHistoryEntry[] | undefined, message: string): Content[] {
  const contents: Content[] = [];

  // First message: rules text as context
  contents.push({
    role: 'user',
    parts: [{ text: 'Here are the complete rules for the game:\n\n' + rulesText }],
  });

  // Map history
  if (history && Array.isArray(history)) {
    for (const entry of history) {
      contents.push({
        role: entry.role,
        parts: [{ text: entry.content }],
      });
    }
  }

  // Add the new user message
  contents.push({
    role: 'user',
    parts: [{ text: message }],
  });

  return contents;
}

export interface StreamRulesAnswerOptions {
  rulesText: string;
  message: string;
  history?: ChatHistoryEntry[];
  apiKey: string;
  /** Omitted for production chat traffic (API default); the eval harness passes 0. */
  temperature?: number;
  /** Output-token cap; defaults to RULES_ASSISTANT_MAX_OUTPUT_TOKENS. */
  maxOutputTokens?: number;
  /** Abandons the call, streamed reply included, after this long; omitted, it waits indefinitely. */
  timeoutMs?: number;
  /** Wraps Gemini's client before the call: the API traces it (api/_api.ts), the eval doesn't. */
  instrument?: (client: GoogleGenAI) => GoogleGenAI;
}

/**
 * Loads Gemini's client. It's about a fifth of the API's bundle, which only
 * a chat uses, so it's a chunk of its own that a cold start doesn't compile
 * (#385); Node keeps it once loaded. The API times the first load as
 * `gemini.load` (api/_api.ts), as this file stays free of Sentry.
 */
export function loadGemini(): Promise<typeof import('@google/genai')> {
  return import('@google/genai');
}

/** Prompt construction + Gemini call; returns the streaming response. */
export async function streamRulesAnswer(
  options: StreamRulesAnswerOptions,
): Promise<AsyncGenerator<GenerateContentResponse>> {
  const { GoogleGenAI } = await loadGemini();
  // v1beta pinned: @google/genai 3 defaults the Developer API to v1, which lacks some models.
  const client = new GoogleGenAI({ apiKey: options.apiKey, apiVersion: 'v1beta' });
  const ai = options.instrument ? options.instrument(client) : client;
  return ai.models.generateContentStream({
    model: RULES_ASSISTANT_MODEL,
    contents: buildContents(options.rulesText, options.history, options.message),
    config: {
      systemInstruction: RULES_ASSISTANT_SYSTEM_INSTRUCTION,
      maxOutputTokens: options.maxOutputTokens ?? RULES_ASSISTANT_MAX_OUTPUT_TOKENS,
      ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options.timeoutMs !== undefined ? { abortSignal: AbortSignal.timeout(options.timeoutMs) } : {}),
    },
  });
}

export interface AskRulesAssistantOptions {
  slug: string;
  /** Extra rulebooks to read with the game's own, as assembleRulesText takes them. */
  parts?: string[];
  /** Where the rules text is read from. */
  reader: RulesTextReader;
  message: string;
  history?: ChatHistoryEntry[];
  apiKey: string;
  temperature?: number;
}

/**
 * The complete ask-a-question pipeline: load grounding text, build the
 * prompt, call Gemini, and collect the streamed reply into one string.
 */
export async function askRulesAssistant(options: AskRulesAssistantOptions): Promise<string> {
  const stream = await streamRulesAnswer({
    rulesText: await assembleRulesText(options.reader, options.slug, options.parts),
    message: options.message,
    history: options.history,
    apiKey: options.apiKey,
    temperature: options.temperature,
  });
  let answer = '';
  for await (const chunk of stream) {
    const text = chunk.text;
    if (text) {
      answer += text;
    }
  }
  return answer;
}
