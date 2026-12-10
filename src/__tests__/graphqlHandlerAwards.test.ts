// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

// Generate's search as api/_api.ts wires it: a Claude client of its own, the search it builds with
// that client, and the whole call timed as a phase.
const wired = vi.hoisted(() => ({ clients: [] as unknown[], searches: [] as unknown[][], run: undefined as unknown }));

vi.mock('../../api/_lib/awardSearch.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_lib/awardSearch.js')>()),
  realAwardSearch: vi.fn((client: unknown) => {
    wired.clients.push(client);
    return async (...args: unknown[]) => {
      wired.searches.push(args);
      return { awards: ['found'] };
    };
  }),
}));

vi.mock('../../api/_lib/timing.js', async (importActual) => {
  const actual = await importActual<typeof import('../../api/_lib/timing.js')>();
  return { ...actual, phase: vi.fn(actual.phase) };
});

vi.mock('../../api/_resolvers/index.js', async (importActual) => ({
  ...(await importActual<typeof import('../../api/_resolvers/index.js')>()),
  createApi: vi.fn(() => vi.fn(async () => {})),
}));

import '../../api/_api';
import { phase } from '../../api/_lib/timing.js';
import { createApi } from '../../api/_resolvers/index.js';
import type { ApiDeps } from '../../api/_resolvers/context';

const getDeps = vi.mocked(createApi).mock.calls[0]![0] as () => ApiDeps;

describe('the awards search the function wires in', () => {
  it('signs in a Claude client for the call, hands the search its words and time, and times it', async () => {
    const wanted = { name: 'Catan', bggId: 13, year: 1995, known: [] };
    vi.mocked(phase).mockClear();
    const answer = await getDeps().awards.search(wanted, 1234);
    expect(answer).toEqual({ awards: ['found'] });
    expect(wired.searches).toEqual([[wanted, 1234]]);
    expect(wired.clients).toHaveLength(1);
    expect(wired.clients[0]).toMatchObject({ messages: expect.anything() as unknown });
    expect(vi.mocked(phase).mock.calls.map(([name]) => name)).toContain('claude.awards');
  });
});
