// What events and logs to Sentry never carry (#354): email addresses, emailed `token=` values
// and failed queries' `params`. Works on any value, as console.error serializes after
// beforeSendLog. Imports nothing.

// RFC 5322 local part, @, two or more labels (so `node_modules/@sentry/node` stays). Local part
// capped at 64 (RFC 5321): unbounded, a long @-less blob costs quadratic time.
const EMAIL = /[\w.!#$%&'*+/=?^`{|}~-]{1,64}@[\w-]+(?:\.[\w-]+)+/g;
// A `token` value up to the next separator, plain or encoded once or twice.
const TOKEN = /(^|[?&#;\s]|%26|%3F|%23|%2526|%253F)(token(?:=|%3D|%253D))(?:(?!%26|%2526)[^&#\s"'])*/gi;
// A failed query's params, to the stack or end, with real or JSON-escaped newlines. Each stops
// at the next `Failed query: `, else long lines cost quadratic time.
const QUERY_PARAMS = /(Failed query: (?:(?!Failed query: )[^\n])*\n)params: [\s\S]*?(?=\n {4}at |$)/g;
const QUERY_PARAMS_ESCAPED =
  /(Failed query: (?:(?!Failed query: )(?:[^"\\]|\\(?!n|Failed query: )[\s\S]))*\\n)params: (?:[^"\\]|\\(?!n {4}at )[\s\S])*/g;
// And as JSON, an error logged with console.error formatted into the
// log's message: its own `params` list.
const PARAMS_JSON = /("params":)\[(?:[^[\]"]|"(?:[^"\\]|\\.)*")*\]/g;

/** `text` with every email address, `token=` value and failed query's values replaced by `[Filtered]`. */
export function scrubText(text: string): string {
  return text
    .replace(QUERY_PARAMS, '$1params: [Filtered]')
    .replace(QUERY_PARAMS_ESCAPED, '$1params: [Filtered]')
    .replace(PARAMS_JSON, '$1"[Filtered]"')
    .replace(EMAIL, '[Filtered]')
    .replace(TOKEN, '$1$2[Filtered]');
}

/** scrubText over any value's texts, however deep; a failed query's `params` are dropped. */
export function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.map(scrubValue);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, inner]) => [
      key,
      key === 'params' ? '[Filtered]' : scrubValue(inner),
    ]),
  );
}
