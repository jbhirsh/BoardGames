import { useEffect } from 'react';

/**
 * Keeps the screen on while `active`. The lock drops when hidden or by the system (battery saver),
 * so it's re-requested then. Unsupported or refused, the screen sleeps; nothing retries until the
 * page returns.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let pending = false;
    let done = false;

    function request() {
      if (pending || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      pending = true;
      navigator.wakeLock.request('screen').then(
        (sentinel) => {
          pending = false;
          if (done) {
            void sentinel.release().catch(() => {});
            return;
          }
          lock = sentinel;
          // Our own release, below, comes after `done`, so it asks nothing;
          // one hiding the page leaves the asking to visibilitychange.
          sentinel.addEventListener('release', () => {
            if (!done) request();
          });
        },
        () => {
          pending = false;
        },
      );
    }

    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
