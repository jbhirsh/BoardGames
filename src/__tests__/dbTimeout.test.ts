// @vitest-environment node
import { once } from 'node:events';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DB_TIMEOUT_MS, database, timedFetch } from '../../api/_db/client';

// The time limit on what the database client sends (api/_db/client.ts).

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
  vi.restoreAllMocks();
});

async function serving(answer: RequestListener): Promise<string> {
  server = createServer(answer);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** A database that takes a request and never answers it. */
const silent = () => serving(() => {});

/** 20 ms in place of the real limit, noting which limit was asked for. */
function short() {
  const limit = AbortSignal.timeout.bind(AbortSignal);
  return vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => limit(20));
}

describe('the database client’s time limit', () => {
  it('gives up on a request never answered', async () => {
    const asked = short();
    await expect(timedFetch(new Request(await silent()))).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(asked).toHaveBeenCalledWith(DB_TIMEOUT_MS);
  });

  it('passes an answer through', async () => {
    const url = await serving((_, res) => res.end('ok'));
    expect(await (await timedFetch(new Request(url))).text()).toBe('ok');
  });

  it('is on the client the API queries with', async () => {
    const asked = short();
    const db = await database({ TURSO_DATABASE_URL: await silent() });
    await expect(db.run(sql`select 1`)).rejects.toThrow();
    expect(asked).toHaveBeenCalledWith(DB_TIMEOUT_MS);
  });
});
