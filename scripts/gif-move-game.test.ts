// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import bought from './gif-scenarios/move-game.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  const fake: Record<string, unknown> = {
    name,
    waitFor: (options?: unknown) => {
      log.push(['waitFor', name, options]);
      return Promise.resolve();
    },
    fill: (value: string) => {
      log.push(['fill', name, value]);
      return Promise.resolve();
    },
    getByLabel: (label: string) => locator(log, `${name} > label ${label}`),
    getByText: (text: string) => locator(log, `${name} > text ${text}`),
    getByRole: (role: string, options: { name: string }) => locator(log, `${name} > ${role} ${options.name}`),
  };
  return fake;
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
    getByText: (text: string) => locator(log, `text ${text}`),
    locator: (css: string) => locator(log, `css ${css}`),
  };
  const gif = {
    hold: (ms: number) => {
      log.push(['wait', ms]);
      return Promise.resolve();
    },
    clickInShot: vi.fn((_page: Page, target: Target) => {
      log.push(['tap', (target as unknown as { name: string }).name]);
      return Promise.resolve();
    }),
    glide: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['glide', 'name' in target ? (target as unknown as { name: string }).name : target]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    click: vi.fn((...args: Parameters<Gif['click']>): Promise<Point> => {
      log.push(['click', (args[1] as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    swipe: vi.fn(),
    drag: vi.fn(),
    scroll: vi.fn((_page: Page, dy: number) => {
      log.push(['scroll', dy]);
      return Promise.resolve();
    }),
    side: 'after',
    origin: 'http://127.0.0.1:4192',
  } as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handler };
}

/** What the scenario's route does with one GraphQL operation, answered and fallen back from. */
async function answerOf(handle: () => (route: unknown) => unknown, name: string, variables: object = {}) {
  const fulfill = vi.fn();
  const fallback = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables }),
  };
  await handle()({ request: () => request, fulfill, fallback });
  const sent = fulfill.mock.calls[0]?.[0] as { body: string } | undefined;
  return { data: sent ? (JSON.parse(sent.body) as { data: Record<string, unknown> }).data : null, fallback };
}

describe('the move-game scenario', () => {
  it('opens on the wishlist, narrowed to the game', () => {
    expect(bought.path).toBe('/?c=want&v=grid&q=lost%20cities');
  });

  it("answers as the owner, and the games query by where the game's moves have taken it", async () => {
    const { page, handle } = fakes();
    await bought.setup(page);
    expect((await answerOf(handle, 'Session')).data).toEqual({ session: { admin: true } });
    expect((await answerOf(handle, 'PendingSuggestions')).data).toEqual({ pendingSuggestions: [] });
    const wanted = (await answerOf(handle, 'Games')).data as { games: { wishlist: Array<{ id: string }> } };
    expect(wanted.games.wishlist.map((g) => g.id)).toContain('lost-cities');

    await answerOf(handle, 'MoveGame', { id: 'lost-cities', to: 'ARRIVING' });
    const arriving = (await answerOf(handle, 'Games')).data as {
      games: { wishlist: Array<{ id: string }>; collection: Array<{ id: string; status: string }> };
    };
    expect(arriving.games.wishlist.map((g) => g.id)).not.toContain('lost-cities');
    expect(arriving.games.collection.at(-1)).toMatchObject({ id: 'lost-cities', status: 'ARRIVING' });

    await answerOf(handle, 'MoveGame', { id: 'lost-cities', to: 'OWNED' });
    const owned = (await answerOf(handle, 'Games')).data as { games: { collection: Array<{ status: string }> } };
    expect(owned.games.collection.at(-1)).toMatchObject({ status: 'OWNED' });

    // What it doesn't answer goes on to the setup module's stubs.
    expect((await answerOf(handle, 'WishlistVotes')).fallback).toHaveBeenCalledOnce();
  });

  it('is ready once the game has its pencil', async () => {
    const { page, log } = fakes();
    await bought.ready(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities', undefined]]);
  });

  it('moves the game to Coming soon with its date, looks at Coming Soon, then moves it to the collection', async () => {
    const { page, gif, log } = fakes();
    await bought.play(page, gif);
    const sheet = 'dialog Edit Lost Cities';
    expect(log.filter(([what]) => what !== 'wait')).toEqual([
      ['tap', 'button Edit Lost Cities'],
      ['waitFor', sheet, undefined],
      ['click', `${sheet} > radio Coming soon`],
      ['fill', `${sheet} > label Arrives`, '2026-12-24'],
      ['click', `${sheet} > button Save`],
      ['waitFor', sheet, { state: 'hidden' }],
      ['tap', 'button Collection'],
      ['waitFor', 'region Coming Soon > button Lost Cities: arriving Dec 24', undefined],
      ['tap', 'button Edit Lost Cities'],
      ['waitFor', sheet, undefined],
      ['click', `${sheet} > radio Collection`],
      ['click', `${sheet} > button Save`],
      ['waitFor', 'region Coming Soon', { state: 'hidden' }],
    ]);
    expect(log.filter(([what]) => what === 'wait').length).toBeGreaterThan(0);
    expect(vi.spyOn(gif, 'click').mock.calls.every(([on]) => on === page)).toBe(true);
  });
});
