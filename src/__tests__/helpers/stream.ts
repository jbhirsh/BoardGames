// Async streams over values a test already has, as the fakes of a model's or a reader's stream.

/** The values, one at a time, each after a turn of the microtask queue. */
export async function* streamOf<T>(...items: T[]): AsyncGenerator<T> {
  for (const item of items) yield await Promise.resolve(item);
}

/** A stream that gives `items`, then fails with `error`. */
export async function* failingStream<T>(error: unknown, ...items: T[]): AsyncGenerator<T> {
  yield* streamOf(...items);
  throw error;
}
