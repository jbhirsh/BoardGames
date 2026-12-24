import { safeStorage } from './safeStorage';

// Whether this device holds the owner's passkey, in localStorage, learned
// by adding (added or already there). A passkey sign-in isn't proof: it may
// use a phone's. It can go stale after deletion; Google sign-in works, and
// clearing site data restores the button.
const KEY = 'gameroom:passkey';

/** Whether this browser has learned that its device holds a passkey. */
export function hasPasskeyHere(): boolean {
  return safeStorage.get(KEY) === '1';
}

/** Remembers that this device holds a passkey (where storage can't, the button just stays). */
export function rememberPasskeyHere(): void {
  safeStorage.set(KEY, '1');
}
