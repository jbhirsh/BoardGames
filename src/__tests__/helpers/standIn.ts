// Standing a fake in for a member jsdom lacks, or one a test must change, for part of a test.

/** Puts `value` at `target[key]`. The answered function puts back what was there, or takes it away. */
export function standIn<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): () => void {
  const had = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
  return () => {
    if (had) Object.defineProperty(target, key, had);
    else Reflect.deleteProperty(target, key);
  };
}
