// The GET address of a query. Apart from client/graphql.ts so the build can write the games query's into the
// page's head (vite.config.ts).

const ENDPOINT = '/api/graphql';

/** The operation's name, which the e2e fixtures route on and Yoga reads from the document anyway. */
export const operationName = (query: string) => /\b(?:query|mutation|subscription)\s+(\w+)/.exec(query)?.[1];

/**
 * Its document, operation name and variables in the query string. The service worker recognises the games
 * query's by its operation name (routeFor in utils/offline.ts).
 */
export function queryUrl(document: { toString(): string }, variables: unknown = {}): string {
  const query = document.toString();
  const params = new URLSearchParams({ query, operationName: operationName(query) ?? '' });
  if (variables && Object.keys(variables).length > 0) params.set('variables', JSON.stringify(variables));
  return `${ENDPOINT}?${params.toString()}`;
}
