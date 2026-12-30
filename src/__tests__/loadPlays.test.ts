// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLastPlays, loadPlays } from '../client/playsApi';
import { gqlError, stubGraphql } from './helpers/graphqlFetch';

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

describe('loadLastPlays', () => {
  it('asks for each play’s game and day, never its players', async () => {
    const play = { id: 'a', gameId: 'azul', part: '', playedOn: '2026-12-19' };
    const spy = stubGraphql({ LastPlays: () => ({ plays: [play] }) });
    expect(await loadLastPlays()).toStrictEqual({ ok: true, data: [{ ...play, createdAt: null, players: [] }] });
    expect(JSON.stringify(spy.mock.calls)).not.toContain('players');
  });

  it('answers a refusal as one', async () => {
    stubGraphql({ LastPlays: () => gqlError('Not yours', 'FORBIDDEN', 403) });
    expect(await loadLastPlays()).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });
});
