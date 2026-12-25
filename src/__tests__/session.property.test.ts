// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { hasSessionCookie } from '../../api/_session';

// The session-cookie check (api/_session.ts) over whatever a browser's
// Cookie header might hold: it decides whether Better Auth loads at all.

const header = fc.oneof(fc.string(), fc.array(fc.string()), fc.constant(undefined));
const pair = fc
  .tuple(fc.stringMatching(/^[a-z_-]{1,12}$/), fc.stringMatching(/^[a-z0-9.]{0,12}$/))
  .map(([k, v]) => `${k}=${v}`);
// Names that differ from the session token's by a prefix or a suffix.
const nearMiss = fc.oneof(
  fc.stringMatching(/^[a-z-]{1,6}$/).map((p) => `${p}better-auth.session_token=a`),
  fc.stringMatching(/^[a-z_]{1,6}$/).map((x) => `better-auth.session_token${x}=a`),
  fc.constant('better-auth.session_data=a'),
);
const token = fc.constantFrom('better-auth.session_token=a.b', '__Secure-better-auth.session_token=a.b');

describe('hasSessionCookie, for any header', () => {
  it('never throws, and answers a boolean', async () => {
    await fc.assert(
      fc.property(header, (cookie) => {
        expect(typeof hasSessionCookie(cookie)).toBe('boolean');
      }),
    );
  });

  it('finds the session cookie wherever it sits among others', async () => {
    await fc.assert(
      fc.property(fc.array(pair), fc.array(pair), token, (before, after, t) => {
        expect(hasSessionCookie([...before, t, ...after].join('; '))).toBe(true);
      }),
    );
  });

  it('finds none in cookies whose names only look like the session token', async () => {
    await fc.assert(
      fc.property(fc.array(fc.oneof(pair, nearMiss)), (pairs) => {
        expect(hasSessionCookie(pairs.join('; '))).toBe(false);
      }),
    );
  });
});
