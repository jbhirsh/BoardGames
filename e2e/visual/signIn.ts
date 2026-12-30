// The pages the owner’s emails open, and /sign-in.
import { answer, CASCADIA_PREVIEW, type Scenario } from './kit';
import { expect, stubAuth, authRefusal } from '../fixtures';
import type { Page } from '@playwright/test';

/** The pages the owner's emails open, each read stubbed. */
export const LINKS: Scenario[] = [
  {
    name: 'approve-link',
    open: async (page) => {
      await answer(page, 'EmailedSuggestion', {
        emailedSuggestion: {
          suggestion: {
            game: 'Cascadia',
            name: 'Sam',
            note: 'Quick to teach, and we always want another round',
            status: 'PENDING',
          },
          preview: CASCADIA_PREVIEW,
        },
      });
      await answer(page, 'Session', { session: { admin: true } });
      await page.goto('/approve?id=sug-0e2eappr0001');
      await expect(page.getByRole('heading', { name: 'Approve Cascadia?' })).toBeVisible();
    },
  },
  {
    name: 'deny-link',
    open: async (page) => {
      await answer(page, 'EmailedSuggestion', {
        emailedSuggestion: {
          suggestion: { game: 'Cascadia', name: 'Sam', note: '', status: 'PENDING' },
          preview: CASCADIA_PREVIEW,
        },
      });
      await answer(page, 'Session', { session: { admin: true } });
      await page.goto('/deny?id=sug-0e2eappr0001');
      await expect(page.getByRole('heading', { name: 'Deny Cascadia?' })).toBeVisible();
    },
  },
  {
    name: 'approve-link-signed-out',
    open: async (page) => {
      await page.goto('/approve?id=sug-0e2eappr0001');
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    },
  },
];

/** A passkey's registration options, as Better Auth's passkey plugin answers them. */
export const REGISTER_OPTIONS = {
  challenge: 'ZTJlLWNoYWxsZW5nZS0wMDAx',
  rp: { name: 'The Game Room', id: 'localhost' },
  user: { id: 'ZTJlLXVzZXItMDAwMQ', name: 'Jess', displayName: 'Jess' },
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
  timeout: 60000,
  attestation: 'none',
  excludeCredentials: [],
  authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
};

/**
 * The owner adding a passkey, WebAuthn answered at once (a shot-only stand-in; phone.spec.ts uses
 * the virtual authenticator). `refuse` says one is already held.
 */
async function addPasskeyAnswered(page: Page, refuse = false): Promise<void> {
  await page.addInitScript((refuse) => {
    const bytes = () => new Uint8Array([1, 2, 3, 4]).buffer;
    const credential = {
      id: 'AQIDBA',
      rawId: bytes(),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      response: { clientDataJSON: bytes(), attestationObject: bytes(), getTransports: () => ['internal'] },
      getClientExtensionResults: () => ({}),
    };
    if (typeof window.PublicKeyCredential !== 'function') {
      // A function, as the real one is, with the two questions the sign-in library asks of it.
      const StandIn = Object.assign(function PublicKeyCredential() {}, {
        isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(true),
        isConditionalMediationAvailable: () => Promise.resolve(false),
      });
      Object.defineProperty(window, 'PublicKeyCredential', { value: StandIn, configurable: true, writable: true });
    }
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: () =>
          refuse
            ? Promise.reject(new DOMException('The authenticator was previously registered', 'InvalidStateError'))
            : Promise.resolve(credential),
        get: () => Promise.resolve(null),
      },
    });
  }, refuse);
  await stubAuth(page, '/passkey/generate-register-options', () => REGISTER_OPTIONS);
  await stubAuth(page, '/passkey/verify-registration', () => ({ id: 'passkey-1' }));
}

/** What client/passkeyHere.ts stored on an earlier visit: this device has a passkey. */
async function passkeyRemembered(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('gameroom:passkey', '1');
  });
}

/** Better Auth's session for another Google account. */
const anotherAccount = () => ({ user: { email: 'sam.rivera@gmail.com' }, session: {} });

/** Better Auth's answer to adding a passkey on a session over a day old. */
const notFresh = () => authRefusal(403, 'SESSION_NOT_FRESH');

/** /sign-in's states (components/SignInPage.tsx). */
export const SIGN_IN: Scenario[] = [
  {
    name: 'sign-in',
    open: async (page) => {
      await page.goto('/sign-in');
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    },
  },
  {
    name: 'sign-in-error',
    open: async (page) => {
      await page.goto('/sign-in?error=access_denied');
      await expect(page.getByRole('alert')).toHaveText('Signing in with Google was cancelled.');
      await expect(page).toHaveURL(/\/sign-in$/);
    },
  },
  {
    name: 'sign-in-other-account',
    open: async (page) => {
      await stubAuth(page, '/get-session', anotherAccount);
      await page.goto('/sign-in');
      await expect(page.getByText(/You're signed in as sam\.rivera@gmail\.com/)).toBeVisible();
    },
  },
  {
    name: 'sign-in-owner',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await page.goto('/sign-in');
      await expect(page.getByRole('button', { name: 'Add a passkey on this device' })).toBeVisible();
    },
  },
  {
    name: 'sign-in-passkey-added',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await addPasskeyAnswered(page);
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
      await expect(page.getByText('Passkey added. Next time, sign in with Face ID.')).toBeVisible();
    },
  },
  {
    name: 'sign-in-passkey-already-here',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await addPasskeyAnswered(page, true);
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
      await expect(page.getByText('This device already has a passkey. Next time, sign in with Face ID.')).toBeVisible();
    },
  },
  {
    name: 'sign-in-owner-passkey-known',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await passkeyRemembered(page);
      await page.goto('/sign-in');
      await expect(page.getByText('This device has a passkey. Next time, sign in with Face ID.')).toBeVisible();
    },
  },
  {
    name: 'sign-in-old-session',
    open: async (page) => {
      await answer(page, 'Session', { session: { admin: true } });
      await stubAuth(page, '/passkey/generate-register-options', notFresh);
      await page.goto('/sign-in');
      await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
      await expect(page.getByText(/Adding a passkey needs a sign-in from today/)).toBeVisible();
      // Move the pointer away: the notice moves the button, and WebKit un-hovers late, racing the shot.
      await page.mouse.move(0, 0);
    },
  },
];
