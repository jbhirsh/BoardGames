// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Locator, Page } from '@playwright/test';
import { GAMES_WHO_WON } from '../e2e/cards.ts';
import type { Gif } from './gif-types.ts';
import whoWon from './gif-scenarios/score-who-won.ts';

/** A locator named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options: { name: string }) => locator(log, `${name} > ${role} ${options.name}`),
  };
}

function fakes(side: Gif['side']) {
  const log: unknown[][] = [];
  const holds: number[] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    getByRole: (role: string, options: { name: string }) => locator(log, `${role} ${options.name}`),
    getByText: (text: string) => locator(log, `text ${text}`),
  };
  const gif = {
    side,
    clickInShot: vi.fn((_page: Page, target: Locator) => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve();
    }),
    hold: vi.fn((ms: number) => {
      holds.push(ms);
      return Promise.resolve();
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log, holds, handle: () => handler };
}

describe('the score-who-won scenario', () => {
  it('records the phone, light, on a party game’s score page', () => {
    expect(whoWon.name).toBe('score-who-won');
    expect(whoWon.path).toBe('/score/cards-against-humanity');
    expect(whoWon.viewport).toEqual({ width: 402, height: 874 });
    expect(whoWon.colorScheme).toBe('light');
  });

  it('answers the games query with the card, and leaves other calls be', async () => {
    const { page, gif, handle } = fakes('after');
    await whoWon.setup(page);
    const sent: unknown[] = [];
    const route = (operationName: string) => ({
      request: () => ({
        method: () => 'POST',
        postDataJSON: () => ({ operationName }),
        url: () => 'http://x/api/graphql',
      }),
      fulfill: (answer: { body: string }) => sent.push(JSON.parse(answer.body)),
      fallback: () => sent.push('fallback'),
    });
    await handle()(route('Games'));
    await handle()(route('Session'));
    expect(sent).toEqual([{ data: GAMES_WHO_WON }, 'fallback']);
    await whoWon.ready(page);
    expect(vi.spyOn(gif, 'hold')).not.toHaveBeenCalled();
  });

  it('names a winner for two rounds, then ends the game', async () => {
    const { page, gif, log, holds } = fakes('after');
    await whoWon.play(page, gif);
    const group = 'group Who won the black card? > button Player 2';
    expect(log).toEqual([
      ['click', 'button Start'],
      ['click', group],
      ['click', 'button Add round 1'],
      ['click', group],
      ['click', 'button Add round 2'],
      ['click', 'button End game'],
      ['waitFor', 'text Player 2 wins.'],
    ]);
    expect(holds).toEqual([1000, 1500, 800, 1000, 800, 1000, 2200]);
  });

  it('only shows main’s form before', async () => {
    const { page, gif, log } = fakes('before');
    await whoWon.play(page, gif);
    expect(log).toEqual([['click', 'button Start']]);
  });
});
