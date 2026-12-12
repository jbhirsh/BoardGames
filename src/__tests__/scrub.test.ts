// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { scrubText, scrubValue } from '../../api/_lib/scrub';

// What api/_lib/scrub.ts leaves of a string and of any value: exact outputs,
// beside scrub.property.test.ts's "never leaks" properties.

const F = '[Filtered]';

describe('scrubText', () => {
  it('replaces an email address and nothing around it', () => {
    expect(scrubText('mail jess.b+x@example.co.uk now')).toBe(`mail ${F} now`);
    expect(scrubText('at node_modules/@sentry/node')).toBe('at node_modules/@sentry/node');
  });

  it("replaces a token's whole value, at the start of the text or after a separator", () => {
    expect(scrubText('token=abc123')).toBe(`token=${F}`);
    expect(scrubText('TOKEN=abc123')).toBe(`TOKEN=${F}`);
    expect(scrubText('GET /approve?token=abc123&x=1 end')).toBe(`GET /approve?token=${F}&x=1 end`);
    expect(scrubText('/a#token=abc123#b')).toBe(`/a#token=${F}#b`);
    expect(scrubText('a;token=abc;b')).toBe(`a;token=${F}`);
    expect(scrubText('a token=abc123 b')).toBe(`a token=${F} b`);
    expect(scrubText('a\ttoken=abc123\tb')).toBe(`a\ttoken=${F}\tb`);
    expect(scrubText('{"u":"/x?token=abc123"}')).toBe(`{"u":"/x?token=${F}"}`);
    expect(scrubText("'/x?token=abc123'")).toBe(`'/x?token=${F}'`);
  });

  it('leaves a name that only ends in token alone', () => {
    expect(scrubText('mytoken=abc123')).toBe('mytoken=abc123');
    expect(scrubText('x-token=abc123')).toBe('x-token=abc123');
  });

  it('replaces a token that is URL-encoded once or twice, up to its encoded separator', () => {
    expect(scrubText('callbackURL=%2Fx%3Ftoken%3Dabc123%26y%3D1')).toBe(`callbackURL=%2Fx%3F` + `token%3D${F}%26y%3D1`);
    expect(scrubText('u=%252Fx%253Ftoken%253Dabc123%2526y%253D1')).toBe(`u=%252Fx%253Ftoken%253D${F}%2526y%253D1`);
    expect(scrubText('u=%2Fx%26token%3Dabc123')).toBe(`u=%2Fx%26token%3D${F}`);
    expect(scrubText('u=%2Fx%23token%3Dabc123')).toBe(`u=%2Fx%23token%3D${F}`);
  });

  it("replaces a failed query's values up to its stack, or its end", () => {
    const sql = 'Failed query: select 1 from t where a = ?\n';
    expect(scrubText(`${sql}params: secret,other\n    at fn (file.ts:1:1)`)).toBe(
      `${sql}params: ${F}\n    at fn (file.ts:1:1)`,
    );
    expect(scrubText(`${sql}params: secret\nstill secret\n at not a frame`)).toBe(`${sql}params: ${F}`);
    expect(scrubText(`${sql}params: secret`)).toBe(`${sql}params: ${F}`);
  });

  it('does the same inside a JSON string, where its line breaks are escapes', () => {
    const sql = 'Failed query: select 1 from t where a = ?\\n';
    expect(scrubText(`${sql}params: secret,other\\n    at fn (file.ts:1:1)`)).toBe(
      `${sql}params: ${F}\\n    at fn (file.ts:1:1)`,
    );
    // A backslash before a space or a line break is part of the SQL or the values, not an end.
    expect(scrubText('Failed query: select \\ 1\\nparams: a\\ b,secret\\n    at fn')).toBe(
      `Failed query: select \\ 1\\nparams: ${F}\\n    at fn`,
    );
    expect(scrubText('Failed query: select \\\n1\\nparams: a\\\nb\\n    at fn')).toBe(
      `Failed query: select \\\n1\\nparams: ${F}\\n    at fn`,
    );
    expect(scrubText(`${sql}params: secret"}`)).toBe(`${sql}params: ${F}"}`);
  });

  it("replaces a logged error's params list as JSON", () => {
    expect(scrubText('{"query":"q","params":["a","b\\"c",1]}')).toBe(`{"query":"q","params":"${F}"}`);
  });

  it('leaves plain text alone', () => {
    expect(scrubText('nothing to see here')).toBe('nothing to see here');
  });
});

describe('scrubValue', () => {
  it('scrubs a string, and passes anything that is not text, a list or an object through', () => {
    expect(scrubValue('a@b.com')).toBe(F);
    expect(scrubValue(7)).toBe(7);
    expect(scrubValue(true)).toBe(true);
    expect(scrubValue(null)).toBeNull();
    expect(scrubValue(undefined)).toBeUndefined();
  });

  it('scrubs each text in lists and objects, however deep, keeping their shape', () => {
    expect(scrubValue(['a@b.com', 2, ['x?token=abc', null]])).toEqual([F, 2, [`x?token=${F}`, null]]);
    expect(scrubValue({ who: 'a@b.com', n: 3, nested: { list: ['c@d.org'], ok: 'fine' } })).toEqual({
      who: F,
      n: 3,
      nested: { list: [F], ok: 'fine' },
    });
    expect(Array.isArray(scrubValue([]))).toBe(true);
  });

  it("drops a failed query's params whole, at any depth, but keeps every other key", () => {
    expect(scrubValue({ query: 'q', params: ['secret', { deep: 1 }], inner: { params: 'x', kept: 'y' } })).toEqual({
      query: 'q',
      params: F,
      inner: { params: F, kept: 'y' },
    });
  });
});
