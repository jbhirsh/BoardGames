// Throwing what a test is given, which needn't be an Error: code under test must cope with any value.

/** Throws `value` at once. */
export function throwValue(value: unknown): never {
  throw value;
}

/** A promise rejected with `value`. */
export async function rejectWith(value: unknown): Promise<never> {
  return Promise.resolve().then(() => throwValue(value));
}
