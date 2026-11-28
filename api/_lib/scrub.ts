// What the API's events and logs to Sentry never carry (api/_lib/sentry.ts's
// beforeSend and beforeSendLog, #354):
//   - an email address (the owner's, which Better Auth's messages can name);
//   - an emailed link's `token=` value, plain or URL-encoded (an old link's
//     query string, or one inside a `callbackURL=` parameter);
//   - a failed query's values: drizzle's DrizzleQueryError says
//     `Failed query: <sql>\nparams: <values>`, the values being a
//     suggestion's note, a session's token or a caller's IP.
// Console lines and error messages are free text, so this works on any
// string, and on any value a log attribute holds (scrubValue), as Sentry
// serializes an error logged with console.error only after beforeSendLog.
// The rest of what Sentry collects is held back by its own
// `dataCollection` setting.
//
// Imports nothing: pure functions of their input.

// An address: a local part of any of the characters one may hold (RFC
// 5322's atext and dots), an @, then a domain of at least two labels. A
// path such as `node_modules/@sentry/node` has no dot in what follows its @,
// so it stays. The local part is at most 64 characters, an address's own
// limit (RFC 5321): unbounded, a long run with no @ (a base64 blob in a log
// line) is tried from each of its characters, each try reading to its end,
// which takes time by the square of its length.
const EMAIL = /[\w.!#$%&'*+/=?^`{|}~-]{1,64}@[\w-]+(?:\.[\w-]+)+/g;
// A `token` parameter's value, up to the next separator: plain (`token=`),
// encoded once (`token%3D`, inside another URL's parameter, its `&` as
// `%26`) or twice.
const TOKEN = /(^|[?&#;\s]|%26|%3F|%23|%2526|%253F)(token(?:=|%3D|%253D))(?:(?!%26|%2526)[^&#\s"'])*/gi;
// A failed query's values, after its SQL: to the error's stack, or the end.
// As Error.message or stack, with real line breaks; inside a JSON string
// (a log's formatted message), with `\n` escapes and `\"` quotes.
// Each stops at the next `Failed query: ` (in the JSON string, after a
// backslash too, which would read it as an escape), which reaches the same line
// break: read to the line's end from every one, a long line of them takes
// time by the square of its length.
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

/**
 * Any value through scrubText: each text in it, in lists and objects
 * however deep, and a failed query's own `params` dropped whole.
 */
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
