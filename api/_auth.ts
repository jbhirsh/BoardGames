import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';

// For api/_api.ts, which loads this module only when a request needs it.
export { toNodeHandler } from 'better-auth/node';
import { oAuthProxy } from 'better-auth/plugins/oauth-proxy';
import { passkey } from '@better-auth/passkey';
import type { LibSQLDatabase } from 'drizzle-orm/libsql';
import { database } from './_db/client.js';
import { authAccount, authPasskey, authSession, authUser, authVerification } from './_db/schema.js';
import type { Headers } from './_lib/json.js';
import { isOwnerEmail } from './_lib/owner.js';
import { hasSessionCookie } from './_session.js';
import type { OwnerSession } from './_resolvers/context.js';
import { reportError } from './_lib/sentry.js';

// The owner's sign-in (#296), at /api/auth/*: Google, then a passkey. Only verified
// SUGGESTIONS_TO is owner. Previews sign in through production, holding nothing that makes a
// real-site session. `_` files aren't routes.

/** The production site, where Google sends every sign-in back to. */
export const PRODUCTION_ORIGIN = 'https://board-games-silk.vercel.app';

export type Env = Record<string, string | undefined>;

/** Whether this deployment is the real site. */
const isProduction = (env: Env) => env.VERCEL_ENV === 'production';

/**
 * The origin cookies and passkeys are bound to. A preview's is its branch address, stable across
 * pushes, so passkeys keep working. Elsewhere, Vite's.
 */
export function authOrigin(env: Env): string {
  if (isProduction(env)) return PRODUCTION_ORIGIN;
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_BRANCH_URL) return `https://${env.VERCEL_BRANCH_URL}`;
  return 'http://localhost:5173';
}

/**
 * Origins sign-in may come from or go to: this deployment's, plus a preview's per-deployment
 * one. No wildcard: vercel.app patterns could match strangers.
 */
export function trustedOrigins(env: Env): string[] {
  const own = authOrigin(env);
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_URL) return [...new Set([own, `https://${env.VERCEL_URL}`])];
  return [own];
}

/**
 * The Better Auth routes the app uses, by pattern (`ctx.path`, after URL parsing). They cover
 * Google sign-in and return, passkeys, sign-out, session, health and error.
 */
const ROUTES = new Set([
  '/sign-in/social',
  '/callback/:id',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/generate-authenticate-options',
  '/passkey/verify-authentication',
  '/sign-out',
  '/get-session',
  '/ok',
  '/error',
]);

/**
 * Only ROUTES answer, plus, on previews, the proxy's completion (production's encrypted profile
 * into a session). Production refuses it; both refuse the older completion route.
 */
export function allowedRoute(path: string | undefined, env: Env): boolean {
  if (path === undefined) return false;
  return ROUTES.has(path) || (!isProduction(env) && path === '/callback/:id/oauth-proxy');
}

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} not set`);
  return value;
}

const DAY_S = 24 * 60 * 60;

/** What Better Auth's logger publishes (warn and up): to the console, as its own logger would. */
type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Logs errors to Sentry too, as some (OAuth callback redirects to /sign-in?error) are only logged. */
export function authLog(level: LogLevel, message: string, ...args: unknown[]): void {
  if (level === 'error') {
    const cause = args.find((arg) => arg instanceof Error) ?? new Error(message);
    void reportError(`auth: ${message}`, cause);
    return;
  }
  if (level === 'warn') console.warn('auth:', message, ...args);
  else console.log('auth:', message, ...args);
}

/** Better Auth's route error handler: a 4xx is the request's fault and unreported; else Sentry. */
export async function reportAuthError(error: unknown): Promise<void> {
  if (isAPIError(error) && error.statusCode < 500) return;
  await reportError('auth api error:', error);
}

/** Better Auth's options for this deployment, storing through `db`. */
function authOptions(env: Env, db: LibSQLDatabase) {
  const origin = authOrigin(env);
  return {
    appName: 'The Game Room',
    baseURL: origin,
    secret: required(env, 'BETTER_AUTH_SECRET'),
    trustedOrigins: trustedOrigins(env),
    // Keyed by model name, as the adapter looks tables up. Better Auth's schema check reads this,
    // not the database.
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        auth_user: authUser,
        auth_session: authSession,
        auth_account: authAccount,
        auth_verification: authVerification,
        auth_passkey: authPasskey,
      },
    }),
    user: { modelName: 'auth_user' },
    // 30 days from last use: a session over a day old is extended, cookie too. Adding a passkey
    // needs a sign-in within the day.
    session: { modelName: 'auth_session', expiresIn: 30 * DAY_S, updateAge: DAY_S, freshAge: DAY_S },
    // The app never calls Google, so its tokens are never read; they're
    // kept encrypted all the same.
    account: { modelName: 'auth_account', encryptOAuthTokens: true },
    verification: { modelName: 'auth_verification' },
    // Decided on #296: no rate limiter. An unfinished sign-in leaves a verification row that expires.
    rateLimit: { enabled: false },
    // Better Auth's errors land on the app's page, as /sign-in?error=<code>,
    // and what goes wrong inside it reaches Sentry.
    onAPIError: { errorURL: '/sign-in', onError: reportAuthError },
    logger: { level: 'warn' as const, log: authLog },
    advanced: {
      // Checked everywhere, tests included (Better Auth skips it under
      // NODE_ENV=test unless told).
      disableOriginCheck: false,
    },
    // Ahead of every plugin's hooks. Reads `env` as each request comes.
    hooks: {
      before: createAuthMiddleware((ctx) => {
        if (!allowedRoute(ctx.path, env)) throw new APIError('NOT_FOUND');
        return Promise.resolve();
      }),
    },
    socialProviders: {
      google: {
        clientId: required(env, 'GOOGLE_CLIENT_ID'),
        // Only production exchanges codes, but the provider needs some secret: previews use a stand-in
        // whatever the environment holds (scripts/check-auth-env.ts).
        clientSecret: isProduction(env) ? required(env, 'GOOGLE_CLIENT_SECRET') : 'exchanged-by-production',
        prompt: 'select_account' as const,
        // Previews are handed an ID token with each profile; production would accept it for an hour.
        disableIdTokenSignIn: true,
      },
    },
    plugins: [
      passkey({
        rpID: new URL(origin).hostname,
        rpName: 'The Game Room',
        origin,
        schema: { passkey: { modelName: 'auth_passkey' } },
      }),
      // Google calls back only to production, which sends previews an encrypted profile. An
      // OAUTH_PROXY_SECRET holder still gets profiles and tokens of sign-ins it starts. It picks
      // scopes, though Google's consent screen shows them.
      oAuthProxy({ productionURL: PRODUCTION_ORIGIN, secret: required(env, 'OAUTH_PROXY_SECRET') }),
    ],
  };
}

/** Better Auth for this deployment, storing through `db`. */
export const makeAuth = (env: Env, db: LibSQLDatabase) => betterAuth(authOptions(env, db));
export type Auth = ReturnType<typeof makeAuth>;

let instance: Promise<Auth> | undefined;

/**
 * This instance's Better Auth, made on first use, once its database is open
 * and checked (api/_db/client.ts). One that fails (a setting missing, the
 * database out of reach) is tried afresh by the next request.
 */
export function auth(env: Env = process.env): Promise<Auth> {
  instance ??= database(env)
    .then((db) => makeAuth(env, db))
    .catch((err: unknown) => {
      instance = undefined;
      throw err;
    });
  return instance;
}

/**
 * Whether the request's session is the owner's (live, verified `ownerEmail()`). No cookie
 * answers at once, sparing the database. A renewed cookie is returned, or the browser's
 * would expire. Unreadable sessions are reported and signed out.
 */
export function ownerSessionReader(getAuth: () => Promise<Auth>, ownerEmail: () => string | null) {
  return async (headers: Headers): Promise<OwnerSession> => {
    if (!hasSessionCookie(headers.cookie)) return { owner: false };
    try {
      const { headers: answer, response } = await (
        await getAuth()
      ).api.getSession({ headers: fromNodeHeaders(headers), returnHeaders: true });
      const setCookies = answer.getSetCookie();
      const user = response?.user;
      const owner = user !== undefined && user.emailVerified && isOwnerEmail(user.email, ownerEmail());
      return setCookies.length ? { owner, setCookies } : { owner };
    } catch (err) {
      await reportError('auth: the session could not be read', err);
      return { owner: false };
    }
  };
}
