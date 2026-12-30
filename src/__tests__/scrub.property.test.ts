// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { DrizzleQueryError } from 'drizzle-orm';
import { scrubText, scrubValue } from '../../api/_lib/scrub';
import { filterTokens, withoutToken } from '../utils/emailedLinks';

// Scrubs of personal data for Sentry, over any text: the API's logs
// (scrub.ts) and browser's (emailedLinks.ts).

/** A link token's value as an emailed link carries one, or any run of URL-safe characters. */
const token = fc.stringMatching(/^[A-Za-z0-9_~.%-]{1,40}$/);
const words = fc.array(fc.oneof(fc.string(), fc.webUrl({ withQueryParameters: true })), { maxLength: 4 });
/** A URL with a token among its other parameters, as an old emailed link has. */
const tokenUrl = fc
  .tuple(fc.webUrl(), fc.array(fc.stringMatching(/^[a-z]{1,8}=[a-z0-9]{0,8}$/), { maxLength: 3 }), fc.nat(3), token)
  .map(([url, params, at, value]) => {
    const all = [...params];
    all.splice(Math.min(at, all.length), 0, `token=${value}`);
    return { url: `${url.split('?')[0]}?${all.join('&')}`, value };
  });
const inText = (part: string, around: string[]) => [...around.slice(0, 2), part, ...around.slice(2)].join(' ');

describe.each([
  ['scrubText (the API)', scrubText],
  ['filterTokens (the browser)', filterTokens],
])('%s, for any text', (_, scrub) => {
  it('never throws, and scrubbing twice changes nothing more', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          words.map((w) => w.join(' ')),
        ),
        (text) => {
          const once = scrub(text);
          expect(scrub(once)).toBe(once);
        },
      ),
    );
  });

  it("leaves no emailed link's token, wherever its link sits in the text", async () => {
    await fc.assert(
      fc.property(tokenUrl, words, ({ url, value }, around) => {
        const out = scrub(inText(url, around));
        expect(out).not.toContain(`token=${value}`);
      }),
    );
  });

  it("leaves no URL-encoded token, as a link inside another's parameter carries one, once or twice over", async () => {
    await fc.assert(
      fc.property(tokenUrl, words, ({ url, value }, around) => {
        const once = encodeURIComponent(url);
        const twice = encodeURIComponent(`/sign-in?callbackURL=${once}`);
        const out = scrub(inText(`/sign-in?callbackURL=${once} then ${twice}`, around));
        expect(out).not.toContain(`token%3D${encodeURIComponent(value)}`);
        expect(out).not.toContain(`token%253D${encodeURIComponent(encodeURIComponent(value))}`);
      }),
    );
  });

  it('changes nothing in text that holds no token', async () => {
    await fc.assert(
      fc.property(fc.string(), (text) => {
        fc.pre(!/token(=|%3d|%253d)/i.test(text) && !text.includes('@'));
        expect(scrub(text)).toBe(text);
      }),
    );
  });
});

describe('scrubText, for any text', () => {
  it('leaves no email address, wherever it sits', async () => {
    await fc.assert(
      fc.property(fc.emailAddress(), words, fc.constantFrom('', '<', '"', '(', 'mailto:'), (email, around, before) => {
        expect(scrubText(inText(`${before}${email}`, around))).not.toContain(email);
      }),
    );
  });
});

/**
 * Each address, however long the part before its `@`. From each `@`, it walks back over what may
 * come before one, and on over a domain. Slow on long runs, which is why the code caps it.
 */
function filterEveryAddress(text: string): string {
  const local = /[\w.!#$%&'*+/=?^`{|}~-]/;
  const domain = /[\w-]+(?:\.[\w-]+)+/y;
  let out = '';
  let done = 0;
  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    let from = at;
    while (from > done && local.test(text.charAt(from - 1))) from--;
    domain.lastIndex = at + 1;
    if (from === at || !domain.test(text)) continue;
    out += `${text.slice(done, from)}[Filtered]`;
    done = domain.lastIndex;
  }
  return out + text.slice(done);
}

describe('scrubText, on a long run with no address', () => {
  // The pattern once rescanned from each character: 200,000 took ~20s, over the
  // test limit.
  it.each([
    ['alone', ''],
    ['before an @ that starts no address', '@nowhere'],
  ])('scrubs a 200,000-character run %s in linear time', (_, after) => {
    const text = `${'a'.repeat(200_000)}${after}`;
    expect(scrubText(text)).toBe(text);
  });

  it('filters the same addresses as a pattern with no cap on the local part', async () => {
    const text = fc.array(fc.oneof(fc.emailAddress(), fc.string(), fc.constantFrom('@', '.', ' ', 'a', '-')), {
      maxLength: 8,
    });
    await fc.assert(
      fc.property(text, (parts) => {
        const joined = parts.join('');
        // Past 64 characters before an @ it isn't an address, and only the last 64 are filtered.
        fc.pre(!/[\w.!#$%&'*+/=?^`{|}~-]{65}@/.test(joined));
        expect(scrubText(joined)).toBe(scrubText(filterEveryAddress(joined)));
      }),
    );
  });
});

describe('scrubText, on a long line of failed-query openings', () => {
  // Each `Failed query: ` was once read to line end twice, quadratic: ~30s
  // for 600,000 characters.
  it('scrubs a 600,000-character line in linear time', () => {
    for (const opening of ['Failed query: ', '\\Failed query: ']) {
      const line = opening.repeat(600_000 / opening.length);
      expect(scrubText(line)).toBe(line);
    }
  });

  it('still filters the values of the last failed query on a line', () => {
    const message = 'Failed query: Failed query: select 1\nparams: secret-note\n    at run (db.js:1:1)';
    expect(scrubText(message)).not.toContain('secret-note');
    expect(scrubText(JSON.stringify(message))).not.toContain('secret-note');
  });
});

describe("scrubText and scrubValue, for any failed query's values", () => {
  /** Values a query might carry: any text, kept apart from the SQL's own words. */
  const values = fc.array(fc.string({ minLength: 6 }), { minLength: 1, maxLength: 4 });
  const sql = 'insert into "suggestions" ("id", "note") values (?, ?)';

  it('leaves none of them in its message, its stack, or the error as JSON in a log line', async () => {
    await fc.assert(
      fc.property(values, (params) => {
        const err = new DrizzleQueryError(sql, params, new Error('timeout'));
        // Each value apart from the rest of the text: the SQL, the stack's frames, the words around.
        const rest = [sql, (err.stack ?? '').split('\n').slice(2).join('\n'), 'label', 'timeout', '[Filtered]'];
        fc.pre(params.every((v) => v.trim() !== '' && !/\n {4}at /.test(v) && !rest.some((r) => r.includes(v))));
        const asJson = JSON.stringify({ message: err.message, stack: err.stack, query: sql, params });
        for (const text of [err.message, err.stack ?? '', `label ${asJson}`]) {
          const out = scrubText(text);
          for (const v of params) expect(out).not.toContain(v);
          expect(out).toContain(sql.split('"')[0]);
        }
        const scrubbed = JSON.stringify(scrubValue({ message: err.message, query: sql, params: [...params] }));
        for (const v of params) expect(scrubbed).not.toContain(JSON.stringify(v).slice(1, -1));
      }),
    );
  });
});

describe("a game night poll's address (src/utils/emailedLinks.ts), whose 16 hex characters are the whole link", () => {
  const pollId = fc.stringMatching(/^[0-9a-f]{16}$/);
  const lead = fc.constantFrom('/', '%2F', '%252F');

  it('never leaves its id in text, however it sits among other words, plain or encoded', async () => {
    await fc.assert(
      fc.property(pollId, lead, words, (id, slash, around) => {
        const out = filterTokens(inText(`${slash}poll${slash}${id}`, around));
        expect(out).not.toContain(id);
      }),
    );
  });

  it('never leaves its id in a URL, and keeps the rest of it', async () => {
    await fc.assert(
      fc.property(fc.webUrl(), pollId, (url, id) => {
        const origin = new URL(url).origin;
        expect(withoutToken(`${origin}/poll/${id}`)).toBe(`${origin}/poll/:id`);
      }),
    );
  });
});
