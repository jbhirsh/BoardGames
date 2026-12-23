// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import hands from './gif-scenarios/cards-hands.ts';

/** A locator that logs what is done to it, named by how it was found, its group's name before its own. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    getByRole: (role: string, options: { name: string }) => locator(log, `${name} > ${role} ${options.name}`),
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
  };
}

function fakes() {
  const log: unknown[][] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    getByRole: (role: string, options: { name: string }) => locator(log, `${role} ${options.name}`),
    waitForTimeout: () => Promise.resolve(),
  };
  const gif = {
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handler };
}

describe('the cards-hands scenario', () => {
  it('records the phone, dark, on the calculator of a game with only approved cards', () => {
    expect(hands.name).toBe('cards-hands');
    expect(hands.path).toBe('/score/fixture-quest');
    expect(hands.viewport).toEqual({ width: 402, height: 874 });
    expect(hands.colorScheme).toBe('dark');
  });

  it('answers the games query with that game and Euchre’s card as its calculator', async () => {
    const { page, handle } = fakes();
    await hands.setup(page);
    const fulfill = vi.fn();
    const request = {
      method: () => 'POST',
      url: () => 'http://x/api/graphql',
      postDataJSON: () => ({ operationName: 'Games', variables: {} }),
    };
    await handle()({ request: () => request, fulfill, fallback: vi.fn() });
    const sent = JSON.parse((fulfill.mock.calls[0]![0] as { body: string }).body) as {
      data: { games: { cards: Array<{ gameId: string; kind: string; body: string }> } };
    };
    expect(sent.data.games.cards.map((c) => [c.gameId, c.kind])).toEqual([
      ['fixture-quest', 'setup'],
      ['fixture-quest', 'scoring'],
      ['fixture-quest', 'calculator'],
    ]);
    expect(JSON.parse(sent.data.games.cards[2]!.body)).toMatchObject({ type: 'hands', seats: null });
  });

  it('is ready once the two partnerships are asked for', async () => {
    const { page, log } = fakes();
    await hands.ready(page);
    expect(log).toEqual([['waitFor', 'region Partnerships']]);
  });

  it('starts, then enters two hands, waiting for the one after each', async () => {
    const { page, gif, log } = fakes();
    await hands.play(page, gif);
    const trump = 'group Who chose trump? > button Team 1';
    const took = (n: number) => `group Tricks they took > button ${n}`;
    expect(log).toEqual([
      ['click', 'button Start'],
      ['click', trump],
      ['click', took(2)],
      ['click', 'button Add hand 1'],
      ['waitFor', 'heading Hand 2'],
      ['click', trump],
      ['click', took(3)],
      ['click', 'button Add hand 2'],
      ['waitFor', 'heading Hand 3'],
    ]);
  });
});
