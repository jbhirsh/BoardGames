// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import score from './gif-scenarios/cards-score.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    isVisible: () => Promise.resolve(true),
    getByText: (text: string) => locator(log, `${name} > text ${text}`),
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
    getByLabel: (label: string) => locator(log, `label ${label}`),
    getByText: (text: string) => locator(log, `text ${text}`),
    keyboard: {
      press: (key: string) => {
        log.push(['press', key]);
        return Promise.resolve();
      },
      type: (text: string, options: { delay: number }) => {
        log.push(['type', text, options.delay]);
        return Promise.resolve();
      },
    },
  };
  const gif = {
    hold: () => Promise.resolve(),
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

describe('the cards-score scenario', () => {
  it('records the phone, dark, on the rules page of a game with only approved cards', () => {
    expect(score.path).toBe('/rules/fixture-quest?p=2');
    expect(score.viewport).toEqual({ width: 402, height: 874 });
    expect(score.colorScheme).toBe('dark');
  });

  it('answers the games query with that game and its three approved parts, and passes the rest on', async () => {
    const { page, handle } = fakes();
    await score.setup(page);
    const games = await route(handle, 'Games');
    const sent = JSON.parse((games.fulfill.mock.calls[0][0] as { body: string }).body) as {
      data: { games: { cards: Array<{ gameId: string; kind: string }>; collection: Array<{ id: string }> } };
    };
    expect(sent.data.games.cards.map((c) => [c.gameId, c.kind])).toEqual([
      ['fixture-quest', 'setup'],
      ['fixture-quest', 'scoring'],
      ['fixture-quest', 'calculator'],
    ]);
    expect(sent.data.games.collection.map((g) => g.id)).toContain('fixture-quest');
    expect((await route(handle, 'Session')).fallback).toHaveBeenCalled();
  });

  it('is ready once the Rule Helper button shows', async () => {
    const { page, log } = fakes();
    await score.ready(page);
    expect(log).toEqual([['waitFor', 'button /Rule Helper/']]);
  });

  it('opens Game end, taps Score, names the players, starts, adds two rounds and waits for the winner', async () => {
    const { page, gif, log } = fakes();
    await score.play(page, gif);
    expect(log.filter(([what]) => what === 'click' || what === 'type' || what === 'press')).toEqual([
      ['click', 'button Rule Helper'],
      ['click', 'region Rule Helper > text Game end'],
      ['click', 'link Open the full score page'],
      ['click', 'label Player 1 name'],
      ['press', 'ControlOrMeta+a'],
      ['type', 'Ana', 200],
      ['click', 'label Player 2 name'],
      ['press', 'ControlOrMeta+a'],
      ['type', 'Ben', 200],
      ['click', 'button Start'],
      ['click', 'spinbutton Ana'],
      ['type', '30', 200],
      ['click', 'spinbutton Ben'],
      ['type', '20', 200],
      ['click', 'button Add round 1'],
      ['click', 'spinbutton Ana'],
      ['type', '25', 200],
      ['click', 'spinbutton Ben'],
      ['type', '0', 200],
      ['click', 'button Add round 2'],
    ]);
    expect(log.at(-1)).toEqual(['waitFor', 'text Ana wins.']);
  });
});
