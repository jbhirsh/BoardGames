// A game added while a tick is still going out stays on the poll (#780).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePoll } from '../hooks/usePoll';
import { stubGraphql } from './helpers/graphqlFetch';
import { waitForHook } from './helpers/waitForHook';

const poll = (games: string[], picks: string[] = []) => ({
  id: '0123456789abcdef',
  title: 'Friday',
  games,
  addedGames: [],
  closesAt: 4_000_000_000_000,
  ballots: [],
  mine: picks.length ? { name: 'Sam', picks, alias: null } : null,
});

afterEach(() => vi.restoreAllMocks());

describe('usePoll', () => {
  it('keeps an added game when an earlier tick answers after it', async () => {
    const server = { games: ['a'], picks: [] as string[] };
    let answerTick = () => {};
    stubGraphql({
      Poll: () => ({ poll: poll(server.games, server.picks) }),
      SetBallot: async () => {
        server.picks = ['a'];
        const asSent = poll(server.games, server.picks);
        await new Promise<void>((done) => (answerTick = done));
        return { setBallot: asSent };
      },
      AddPollGame: () => {
        server.games = ['a', 'b'];
        return { addPollGame: poll(server.games, server.picks) };
      },
    });
    const { result } = renderHook(() => usePoll('0123456789abcdef'));
    await waitForHook(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.toggle('a', 'Sam'));
    let added: Promise<string | null>;
    act(() => {
      added = result.current.addGame(1, 'Sam');
    });
    await act(async () => {
      await waitForHook(() => expect(server.picks).toEqual(['a']));
      // The add waits its turn: sent beside the tick, either answer could overwrite the other.
      await new Promise((done) => setTimeout(done, 0));
      expect(server.games).toEqual(['a']);
      answerTick();
      await added;
    });
    await waitForHook(() => expect(result.current.poll?.games).toEqual(['a', 'b']));
    expect(result.current.mine?.picks).toEqual(['a']);
  });

  it('undoes a tick that failed when the add waiting behind it fails too', async () => {
    let failTick = () => {};
    stubGraphql({
      Poll: () => ({ poll: poll(['a']) }),
      SetBallot: async () => {
        await new Promise<void>((done) => (failTick = done));
        throw new Error('offline');
      },
      AddPollGame: () => {
        throw new Error('offline');
      },
    });
    const { result } = renderHook(() => usePoll('0123456789abcdef'));
    await waitForHook(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.toggle('a', 'Sam'));
    let added: Promise<string | null>;
    act(() => {
      added = result.current.addGame(1, 'Sam');
    });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0));
      failTick();
      expect(await added).not.toBeNull();
    });
    expect(result.current.failed).toBe(true);
    expect(result.current.mine?.picks ?? []).toEqual([]);
  });
});
