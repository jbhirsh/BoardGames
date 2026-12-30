// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { hasSessionCookie, lazyOwnerSession } from '../../api/_session';

describe('hasSessionCookie', () => {
  it('knows the cookie under either of its names, and nothing like it', () => {
    expect(hasSessionCookie('better-auth.session_token=a')).toBe(true);
    expect(hasSessionCookie('x=1; __Secure-better-auth.session_token=a')).toBe(true);
    expect(hasSessionCookie(['x=1', '__Secure-better-auth.session_token=a'])).toBe(true);
    expect(hasSessionCookie('x=1;better-auth.session_token=a')).toBe(true);
    expect(hasSessionCookie('x=1;  __Secure-better-auth.session_token=a')).toBe(true);
    expect(hasSessionCookie('my-better-auth.session_token=a')).toBe(false);
    expect(hasSessionCookie('better-auth.session_data=a')).toBe(false);
    expect(hasSessionCookie(undefined)).toBe(false);
  });
});

describe('lazyOwnerSession', () => {
  it('answers signed out without loading sign-in when there is no session cookie', async () => {
    const load = vi.fn();
    const read = lazyOwnerSession(load, vi.fn());
    expect(await read({})).toEqual({ owner: false });
    expect(await read({ cookie: 'theme=dark' })).toEqual({ owner: false });
    expect(load).not.toHaveBeenCalled();
  });

  it('loads sign-in for a session cookie and answers with its reader', async () => {
    const reader = vi.fn(() => Promise.resolve({ owner: true, setCookies: ['renewed'] }));
    const load = vi.fn(() => Promise.resolve(reader));
    const headers = { cookie: 'better-auth.session_token=x.y' };
    expect(await lazyOwnerSession(load, vi.fn())(headers)).toEqual({ owner: true, setCookies: ['renewed'] });
    expect(reader).toHaveBeenCalledWith(headers);
  });

  it("reports a load that fails and answers signed out, rather than failing the public's reads", async () => {
    const report = vi.fn(async () => {});
    const failure = new Error('chunk missing');
    const read = lazyOwnerSession(() => Promise.reject(failure), report);
    expect(await read({ cookie: 'better-auth.session_token=x' })).toEqual({ owner: false });
    expect(report).toHaveBeenCalledWith(failure);
  });
});
