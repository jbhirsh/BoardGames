// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadPlays } from '../client/playsApi';
import { stubGraphql } from './helpers/graphqlFetch';

// The log read back (#627): a campaign's plays keep their fields, others go without.

afterEach(() => vi.unstubAllGlobals());

const row = { gameId: 'hogwarts-battle', part: '', playedOn: '2026-12-19', createdAt: 1, players: [] };

describe('loadPlays', () => {
  it('keeps a campaign game and house rules, and leaves them off a play that has none', async () => {
    const tried = { ...row, id: 'a', chapter: 'game-4', houseRules: ['Split by cost'] };
    stubGraphql({ Plays: () => ({ plays: [tried, { ...row, id: 'b', chapter: '', houseRules: [] }] }) });
    expect(await loadPlays()).toStrictEqual({ ok: true, data: [tried, { ...row, id: 'b' }] });
  });
});
