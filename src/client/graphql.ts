// The client's one way to the API: request() POSTs typed documents
// (`npm run codegen`) as JSON, for CSRF. Failures resolve to messages, never
// throw. openStream() and readEvents() serve the rules chat over SSE.
// query() uses GET, for the games query, so the worker can cache it.
// Documents are strings, so no GraphQL library ships.

import type { TypedDocumentString } from '../gql/graphql';

const ENDPOINT = '/api/graphql';
const GENERIC_ERROR = 'Something went wrong. Try again in a minute.';

/** `bytes` random bytes as hex: a trace id is 16, a span id 8. */
const randomHex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The DSN's public key, or none for no DSN or one that isn't a URL. */
function publicKey(dsn: string | undefined): string | undefined {
  try {
    return dsn ? new URL(dsn).username || undefined : undefined;
  } catch {
    return undefined;
  }
}

/** A random number in [0, 1), as Sentry samples by. */
const sampleRand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** The start-up trace's two headers, `sentry-trace` and `baggage`; none without a valid DSN. */
function beginTrace(): Record<string, string> | undefined {
  const key = publicKey(import.meta.env.VITE_SENTRY_DSN);
  if (!key) return undefined;
  const traceId = randomHex(16);
  // The baggage is complete, else it'd freeze empty, and decides no sampling. The parent span never exists,
  // making page load and early requests siblings. No valid DSN, no trace.
  const context: Record<string, string> = {
    'sentry-trace_id': traceId,
    'sentry-public_key': key,
    ...(__VERCEL_ENV__ ? { 'sentry-environment': __VERCEL_ENV__ } : {}),
    'sentry-sample_rand': String(sampleRand()),
  };
  const baggage = Object.entries(context)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join(',');
  return { 'sentry-trace': `${traceId}-${randomHex(8)}`, baggage };
}

/**
 * The page's trace until Sentry's SDK takes over: headers and meta tags.
 * Requests precede the SDK, whose page load continues this trace (#354).
 */
let startupTrace = beginTrace();
for (const [name, content] of Object.entries(startupTrace ?? {})) {
  const meta = document.createElement('meta');
  meta.name = name;
  meta.content = content;
  document.head.append(meta);
}

/** The path the visit began on, before any navigation: the page load's, when a trace was begun. */
export const startupPath = startupTrace ? window.location.pathname : undefined;

/** Stops sending the start-up trace: Sentry's SDK, now in, sends its own. */
export function endStartupTrace(): void {
  startupTrace = undefined;
}

/** The trace header a request carries, while the start-up trace lasts. */
const traceHeader = (): Record<string, string> => startupTrace ?? {};

/** What a request comes to: its data, or a readable error and the API's code for it. */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string; status?: string };

/** A GraphQL error as the API sends it: the message, and `extensions.code` (and `status` for a decision taken already). */
interface ApiError {
  message: string;
  code?: string;
  status?: string;
}

/** One GraphQL answer: its data and its errors. */
export interface Answer<T> {
  data: T | null;
  errors: ApiError[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const text = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** The operation's name, which the e2e fixtures route on and Yoga reads from the document anyway. */
const operationName = (query: string) => /\b(?:query|mutation|subscription)\s+(\w+)/.exec(query)?.[1];

function body<TVariables>(document: TypedDocumentString<unknown, TVariables>, variables: TVariables): string {
  const query = document.toString();
  return JSON.stringify({ query, operationName: operationName(query), variables });
}

/**
 * Reads an answer's JSON: whatever it holds that has the shape of `data`
 * and `errors`. The data is trusted to match its document, which codegen
 * checked against the schema the API serves.
 */
function readAnswer<T>(json: unknown): Answer<T> {
  if (!isRecord(json)) return { data: null, errors: [] };
  return {
    data: isRecord(json.data) ? (json.data as T) : null,
    errors: Array.isArray(json.errors)
      ? (json.errors as unknown[]).filter(isRecord).map((e) => {
          const extensions = isRecord(e.extensions) ? e.extensions : {};
          return {
            message: text(e.message) ?? GENERIC_ERROR,
            code: text(extensions.code),
            status: text(extensions.status),
          };
        })
      : [],
  };
}

/**
 * Where failures are reported (#358), set by sentry.ts; importing it
 * here would cycle.
 */
export interface FailureReporter {
  message(
    text: string,
    context: { level: 'info' | 'warning'; tags: Record<string, string>; fingerprint: string[] },
  ): void;
  tagVisit(key: string, value: string): void;
}
let reporter: FailureReporter | undefined;
export function reportFailuresTo(next: FailureReporter): void {
  reporter = next;
}

/** The API's codes for turning a request away on purpose: a rate limit, or a day's or a month's cap. */
const REFUSALS = new Set<string | undefined>(['RATE_LIMITED', 'DAILY_LIMIT', 'SPEND_LIMIT']);

/** Failures already reported this visit, by operation, HTTP status and kind: each is told to Sentry once. */
const reportedFailures = new Set<string>();

/**
 * Reports a visible failure (#358): operation, status, `refused` or failed;
 * never variables; once each per visit. Aborts and offline failures aren't
 * reported.
 */
function reportFailure(document: string, httpStatus: number, refused: boolean): void {
  const operation = operationName(document) ?? 'unnamed';
  const kind = refused ? 'refused' : 'failed';
  const key = `${operation} ${httpStatus} ${kind}`;
  if (reportedFailures.has(key)) return;
  reportedFailures.add(key);
  reporter?.message(`API call ${kind}: ${operation} ${httpStatus}`, {
    level: refused ? 'info' : 'warning',
    tags: { operation, status: String(httpStatus), kind },
    fingerprint: ['api-call', operation, String(httpStatus), kind],
  });
}

/** A fetch that threw: reported unless the app aborted it or the browser is offline. */
function reportThrown(document: string, thrown: unknown): void {
  if (thrown instanceof DOMException && thrown.name === 'AbortError') return;
  if (!navigator.onLine) return;
  reportFailure(document, 0, false);
}

/** An answer as a Result: the first error if there is one, the data if the request went through. */
function settle<T>(answer: Answer<T>, response: Response, document: string): Result<T> {
  const [error] = answer.errors;
  if (error) {
    reportFailure(document, response.status, REFUSALS.has(error.code));
    return { ok: false, error: error.message, code: error.code, status: error.status };
  }
  if (!response.ok || answer.data === null) {
    reportFailure(document, response.status, false);
    return { ok: false, error: GENERIC_ERROR };
  }
  return { ok: true, data: answer.data };
}

/**
 * Opens a subscription over SSE. Resolves on headers; fetch failures
 * reject.
 */
export function openStream<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables,
  signal: AbortSignal,
): Promise<Response> {
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...traceHeader() },
    body: body(document, variables),
    signal,
  });
}

/** The `data:` of each event in a server-sent stream's text, by event name. */
function events(text: string): Array<{ event: string; data: string }> {
  return text.split('\n\n').map((block) => {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    return { event, data: data.join('\n') };
  });
}

/**
 * A subscription's `next` answers, decoded across split reads, until
 * `complete` or end. Keep-alives are skipped; failed reads reject.
 */
export async function* readEvents<T>(reader: ReadableStreamDefaultReader<Uint8Array>): AsyncGenerator<Answer<T>, void> {
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    // Only whole events: the rest waits for the next read.
    const cut = buffer.lastIndexOf('\n\n');
    const end = done ? buffer.length : cut < 0 ? 0 : cut + 2;
    const ready = buffer.slice(0, end);
    buffer = buffer.slice(end);
    for (const { event, data } of events(ready)) {
      if (event === 'complete') return;
      if (event === 'next') yield readAnswer<T>(JSON.parse(data));
    }
    if (done) return;
  }
}

/** The code of the error a refused request or stream answered with, if it said one. */
export async function errorCode(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    const next = events(text).find((e) => e.event === 'next');
    return readAnswer(JSON.parse(next ? next.data : text)).errors[0].code;
  } catch {
    return undefined;
  }
}

/** Sends one query or mutation. */
export async function request<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables,
  signal?: AbortSignal,
): Promise<Result<TResult>> {
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...traceHeader() },
      body: body(document, variables),
      ...(signal ? { signal } : {}),
    });
    return await readResponse<TResult>(response, document);
  } catch (thrown) {
    return failed(document, thrown);
  }
}

/** Reads a response's JSON body into a Result. */
async function readResponse<TResult>(response: Response, document: { toString(): string }): Promise<Result<TResult>> {
  const json: unknown = await response.json().catch(() => undefined);
  return settle(readAnswer<TResult>(json), response, document.toString());
}

/** The Result of a request that threw: reported, with the generic error. */
function failed(document: { toString(): string }, thrown: unknown): { ok: false; error: typeof GENERIC_ERROR } {
  reportThrown(document.toString(), thrown);
  return { ok: false, error: GENERIC_ERROR };
}

/**
 * The GET address of a query: its document, operation name and variables
 * in the query string. The service worker recognises the games query's by
 * its operation name (routeFor in utils/offline.ts).
 */
function queryUrl<TVariables>(document: TypedDocumentString<unknown, TVariables>, variables: TVariables): string {
  const query = document.toString();
  const params = new URLSearchParams({ query, operationName: operationName(query) ?? '' });
  if (variables && Object.keys(variables).length > 0) params.set('variables', JSON.stringify(variables));
  return `${ENDPOINT}?${params.toString()}`;
}

/**
 * A GET query with Yoga's CSRF header (forms can't send it); the API
 * refuses GET mutations. `fresh` bypasses the worker's saved copy
 * (`cache: 'reload'`), as after edits.
 */
export async function query<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables,
  signal?: AbortSignal,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<Result<TResult>> {
  try {
    const response = await fetch(queryUrl(document, variables), {
      headers: { 'x-graphql-yoga-csrf': '1', ...traceHeader() },
      ...(signal ? { signal } : {}),
      ...(fresh ? { cache: 'reload' as const } : {}),
    });
    // The service worker's saved answer, in place of the network's (#360).
    if (response.headers.get('X-From-Cache')) reporter?.tagVisit('games_from_cache', 'true');
    return await readResponse<TResult>(response, document);
  } catch (thrown) {
    return failed(document, thrown);
  }
}
