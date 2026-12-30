import { urlOf } from './urlOf';
import { vi } from 'vitest';

/** One operation a component sent to the API, as client/graphql.ts posts it. */
export interface Operation {
  operationName: string;
  query: string;
  variables: Record<string, unknown>;
}

/** An answer other than plain data: errors, a status, or a Response of the test's own. */
export class Reply {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown) {
    this.status = status;
    this.body = body;
  }
}

/** A GraphQL error as the API sends one. */
export const gqlError = (
  message: string,
  code = 'BAD_REQUEST',
  status = 400,
  extensions: Record<string, unknown> = {},
) => new Reply(status, { errors: [{ message, extensions: { code, ...extensions } }] });

/**
 * Stubs answer variables (and request) with `data`, Reply or Response;
 * throwing fails fetch like a lost network.
 */
export type Handlers = Record<string, (variables: Record<string, unknown>, init?: RequestInit) => unknown>;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** The operation of a POST or GET to /api/graphql (client/graphql.ts's query()), else null. */
function operationOf(input: RequestInfo | URL, init?: RequestInit): Operation | null {
  const url = urlOf(input);
  if (url.startsWith('/api/graphql?')) {
    const params = new URLSearchParams(url.slice('/api/graphql?'.length));
    const variables: unknown = JSON.parse(params.get('variables') ?? '{}');
    const operationName = params.get('operationName');
    const query = params.get('query');
    if (!operationName || !query) return null;
    return { operationName, query, variables: isRecord(variables) ? variables : {} };
  }
  if (url !== '/api/graphql' || typeof init?.body !== 'string') return null;
  const body: unknown = JSON.parse(init.body);
  if (!isRecord(body) || typeof body.query !== 'string' || typeof body.operationName !== 'string') return null;
  return {
    operationName: body.operationName,
    query: body.query,
    variables: isRecord(body.variables) ? body.variables : {},
  };
}

/** Every operation a fetch spy saw, in order. */
export const operations = (spy: { mock: { calls: Array<[RequestInfo | URL, RequestInit?]> } }) =>
  spy.mock.calls.flatMap(([input, init]) => {
    const op = operationOf(input, init);
    return op ? [op] : [];
  });

/** A `Games` stub's own `cards` stand in for ApprovedCards, so one stub holds a test's whole database. */
async function cardsOf(games: Handlers[string], variables: Record<string, unknown>, init?: RequestInit) {
  const out: unknown = await games(variables, init);
  if (out instanceof Response || out instanceof Reply) return out;
  return { approvedCards: (out as { games: { cards?: unknown[] } }).games.cards ?? [] };
}

/**
 * Answers operations from `handlers`, else `other`. Unstubbed operations get
 * a GraphQL error.
 */
export function graphqlFetch(handlers: Handlers, other?: (url: string, init?: RequestInit) => Response) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const op = operationOf(input, init);
    if (!op) {
      if (other) return other(urlOf(input), init);
      throw new Error(`unexpected fetch: ${urlOf(input)}`);
    }
    const games = handlers.Games;
    const handler =
      handlers[op.operationName] ??
      (op.operationName === 'ApprovedCards' && games
        ? (v: Record<string, unknown>) => cardsOf(games, v, init)
        : undefined);
    if (!handler) return Response.json({ errors: [{ message: `no stub for ${op.operationName}` }] }, { status: 400 });
    const out: unknown = await handler(op.variables, init);
    if (out instanceof Response) return out;
    if (out instanceof Reply) return Response.json(out.body, { status: out.status });
    return Response.json({ data: out });
  });
}

/** Installs graphqlFetch as the global fetch for one test. */
export const stubGraphql = (handlers: Handlers, other?: (url: string, init?: RequestInit) => Response) => {
  const spy = graphqlFetch(handlers, other);
  vi.spyOn(globalThis, 'fetch').mockImplementation(spy);
  return spy;
};
