// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import howto from './gif-scenarios/how-to-play.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    isVisible: () => Promise.resolve(true),
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options: { name: string }) => locator(log, `${name} > ${role} ${options.name}`),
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
    getByLabel: (label: string) => locator(log, `label ${label}`),
    getByPlaceholder: (text: string) => locator(log, `placeholder ${text}`),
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

async function route(handle: () => (route: unknown) => unknown, name: string) {
  const fulfill = vi.fn();
  const fallback = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables: {} }),
  };
  await handle()({ request: () => request, fulfill, fallback });
  return { fulfill, fallback };
}

describe('the how-to-play scenario', () => {
  it('records the phone, dark, on the rules page of a game with a How to play card', () => {
    expect(howto.path).toBe('/rules/fixture-quest');
    expect(howto.viewport).toEqual({ width: 402, height: 874 });
    expect(howto.colorScheme).toBe('dark');
  });

  it('answers the games query with the setup and How to play cards, and passes the rest on', async () => {
    const { page, handle } = fakes();
    await howto.setup(page);
    const games = await route(handle, 'Games');
    const sent = JSON.parse((games.fulfill.mock.calls[0]![0] as { body: string }).body) as {
      data: { games: { cards: Array<{ kind: string }> } };
    };
    expect(sent.data.games.cards.map((c) => c.kind)).toEqual(['setup', 'howto']);
    expect((await route(handle, 'Session')).fallback).toHaveBeenCalled();
  });

  it('is ready once the Rule Helper shows', async () => {
    const { page, log } = fakes();
    await howto.ready(page);
    expect(log).toEqual([['waitFor', 'button /Rule Helper/']]);
  });

  it('taps one control at a time: the helper, a count and another, then Ask', async () => {
    const { page, gif, log } = fakes();
    await howto.play(page, gif);
    const card = 'label How to play > group Players';
    expect(log.filter(([what]) => what === 'click').map(([, name]) => name)).toEqual([
      'button Rule Helper',
      'group Rule Helper > button How to play',
      `${card} > button 3`,
      `${card} > button 4`,
      'button Ask AI',
    ]);
    expect(log.at(-1)).toEqual(['waitFor', 'placeholder Ask AI about the rules']);
  });
});
