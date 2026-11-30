import { safeStorage } from './safeStorage';

// Whether this browser's device holds a passkey for the owner's account,
// remembered in localStorage. WebAuthn can't be asked without a prompt, so
// /sign-in (components/SignInPage.tsx) learns it from adding one: added, or
// refused as already there. Adding asks for this device's own authenticator
// only (addPasskey, client/auth.ts), so either answer is about this device.
// It then offers no "Add a passkey" button, which the device would only
// refuse. A passkey sign-in isn't proof: it may use a phone's passkey from
// another device.
//
// It can go stale: a passkey deleted from the device's keychain (or the
// account's) leaves it set, and the page offers none to add. Signing in
// with Google still works, and clearing this site's data in the browser
// forgets it, which brings the button back.
const KEY = 'gameroom:passkey';

/** Whether this browser has learned that its device holds a passkey. */
export function hasPasskeyHere(): boolean {
  return safeStorage.get(KEY) === '1';
}

/** Remembers that this device holds a passkey (where storage can't, the button just stays). */
export function rememberPasskeyHere(): void {
  safeStorage.set(KEY, '1');
}
