import { createAuthClient } from 'better-auth/client';
import { passkeyClient } from '@better-auth/passkey/client';

// Browser side of owner sign-in: Better Auth client and passkeys on this
// site's /api/auth. The API decides ownership (Query.session, useAuth.ts).
// Only sign-in pages import it (SignInPage.tsx, EmailedDecisionPage.tsx),
// keeping it off the home bundle.

const client = createAuthClient({ plugins: [passkeyClient()] });

/** How an action went: done, or Better Auth's (or WebAuthn's) code for why not. */
export type AuthOutcome = { ok: true } | { ok: false; code: string };

/** The code for a request that never got an answer. */
export const NETWORK = 'NETWORK';

/** An answer from Better Auth's client, as an outcome. */
function outcome(result: { error: { code?: string; status?: number } | null }): AuthOutcome {
  if (!result.error) return { ok: true };
  return { ok: false, code: result.error.code ?? (result.error.status ? `HTTP_${result.error.status}` : NETWORK) };
}

/** Runs one of the client's calls, a call that throws (no network) counting as NETWORK. */
async function attempt(call: () => Promise<{ error: { code?: string; status?: number } | null }>) {
  try {
    return outcome(await call());
  } catch {
    return { ok: false as const, code: NETWORK };
  }
}

/**
 * Sends the browser to Google, returning to `returnTo` (default /sign-in),
 * or /sign-in?error=<code> on failure. Full URLs, since previews return
 * through production, which reads bare paths as its own. Resolves only if it
 * couldn't start.
 */
export function signInWithGoogle(returnTo = '/sign-in'): Promise<AuthOutcome> {
  const origin = window.location.origin;
  return attempt(() =>
    client.signIn.social({
      provider: 'google',
      callbackURL: `${origin}${returnTo}`,
      errorCallbackURL: `${origin}/sign-in`,
    }),
  );
}

/** Signs in with a passkey this device holds (Face ID, Touch ID, a security key). */
export function signInWithPasskey(): Promise<AuthOutcome> {
  return attempt(() => client.signIn.passkey());
}

/**
 * Adds this device's passkey (Face ID, Touch ID, Windows Hello only, so
 * results concern this device). Needs a sign-in within a day, else
 * SESSION_NOT_FRESH (client/passkeyHere.ts).
 */
export function addPasskey(): Promise<AuthOutcome> {
  return attempt(() => client.passkey.addPasskey({ authenticatorAttachment: 'platform' }));
}

/** Ends this browser's session, on the server too. */
export function signOut(): Promise<AuthOutcome> {
  return attempt(() => client.signOut());
}

/** The signed-in account's email, or null when signed out (or the session can't be read). */
export async function signedInEmail(): Promise<string | null> {
  try {
    const { data } = await client.getSession();
    return data?.user.email ?? null;
  } catch {
    return null;
  }
}
