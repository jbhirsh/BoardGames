import type { LibSQLDatabase } from 'drizzle-orm/libsql';

// A database where another tab acts mid-operation: a `method` statement runs
// `before` first, when awaited.

type Method = (...args: unknown[]) => unknown;

/** `builder`, and every builder its methods return, running `before` first when it is awaited. */
function runningAfter<T extends object>(builder: T, before: () => Promise<unknown>): T {
  return new Proxy(builder, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (typeof value !== 'function') return value;
      const call = value as Method;
      if (key === 'then') {
        return (resolve: Method, reject: Method) => before().then(() => call.call(target, resolve, reject), reject);
      }
      return (...args: unknown[]) => {
        const out = call.apply(target, args);
        return typeof out === 'object' && out !== null ? runningAfter(out, before) : out;
      };
    },
  });
}

/** `db`, each statement it starts with `method` running `before` just ahead of itself. */
export function meanwhile(
  db: LibSQLDatabase,
  method: 'update' | 'insert' | 'select',
  before: () => Promise<unknown>,
): LibSQLDatabase {
  return new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (key !== method) return value;
      return (...args: unknown[]) => runningAfter((value as Method).apply(target, args) as object, before);
    },
  });
}

/** `db`, running `before` just ahead of its `nth` batch: 2 is between a mutation's reads and its write. */
export function beforeBatch(db: LibSQLDatabase, nth: number, before: () => Promise<unknown>): LibSQLDatabase {
  let batches = 0;
  return new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (key !== 'batch') return value;
      return async (...args: unknown[]) => {
        if (++batches === nth) await before();
        return (value as Method).apply(target, args);
      };
    },
  });
}
