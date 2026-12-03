// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point } from './gif-types.ts';
import picker from './gif-scenarios/box-art-picker.ts';

/** A locator that logs what is done to it, named by how it was found, well inside the window. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    boundingBox: () => Promise.resolve({ x: 20, y: 400, width: 100, height: 40 }),
    evaluate: () => Promise.resolve(false),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    getByLabel: (label: string) => locator(log, `${name} > label ${label}`),
    getByRole: (role: string, options?: { name: string }) => locator(log, `${name} > ${role} ${options?.name ?? ''}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  const handlers: Array<(route: unknown) => unknown> = [];
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handlers.push(h);
      return Promise.resolve();
    }),
    viewportSize: () => ({ width: 402, height: 874 }),
    getByRole: (role: string, options?: { name: string }) => locator(log, `${role} ${options?.name ?? ''}`),
    waitForFunction: () => Promise.resolve(),
    waitForTimeout: () => Promise.resolve(),
    keyboard: {
      type: (text: string) => {
        log.push(['type', text]);
        return Promise.resolve();
      },
    },
  };
  const gif = {
    glide: vi.fn((): Promise<Point> => Promise.resolve({ x: 0, y: 0 })),
    click: vi.fn((...args: Parameters<Gif['click']>): Promise<Point> => {
      log.push(['click', (args[1] as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    drag: vi.fn((_page: Page, from: Point, to: Point) => {
      log.push(['drag', from, to]);
      return Promise.resolve();
    }),
    scroll: vi.fn(),
    side: 'after',
    origin: 'http://127.0.0.1:4192',
  } as Gif;
  return { page: page as unknown as Page, gif, log, handlers };
}

/** What the scenario's GraphQL route does with one operation. */
async function answerOf(handler: (route: unknown) => unknown, name: string) {
  const fulfill = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables: {} }),
  };
  await handler({ request: () => request, fulfill, fallback: vi.fn() });
  const sent = fulfill.mock.calls[0]?.[0] as { body: string } | undefined;
  return sent ? (JSON.parse(sent.body) as { data: Record<string, unknown> }).data : null;
}

describe('the box art picker scenario', () => {
  it('opens on the wishlist, where the add form is', () => {
    expect(picker.path).toBe('/?c=want&v=grid');
  });

  it('serves the drawn covers and answers the owner, the lookup, the editions and the add', async () => {
    const { page, handlers } = fakes();
    await picker.setup(page);
    expect(handlers).toHaveLength(2);
    const fulfill = vi.fn();
    await handlers[0]({ request: () => ({ url: () => 'http://x/e2e-covers/tall-1.svg' }), fulfill });
    expect(fulfill).toHaveBeenCalledWith(expect.objectContaining({ contentType: 'image/svg+xml' }));

    const owner = handlers[1];
    expect(await answerOf(owner, 'Session')).toEqual({ session: { admin: true } });
    expect(await answerOf(owner, 'PreviewGame')).toMatchObject({ previewGame: { outcome: 'FOUND' } });
    const covers = (await answerOf(owner, 'BoxArtCovers')) as { boxArtCovers: { covers: Array<{ main: boolean }> } };
    expect(covers.boxArtCovers.covers.map((c) => c.main)).toEqual([true, false, false]);
    expect(await answerOf(owner, 'AddGame')).toEqual({ addGame: { lookup: null } });
  });

  it('is ready once the add form is up', async () => {
    const { page, log } = fakes();
    await picker.ready(page);
    expect(log).toEqual([['waitFor', 'form Add a game']]);
  });

  it('looks a game up, picks the tall cover, zooms twice, drags it and adds the game', async () => {
    const { page, gif, log } = fakes();
    await picker.play(page, gif);
    const form = 'form Add a game';
    expect(
      log.map(([what, name]) => (what === 'drag' ? 'drag' : `${what} ${String(name).replace(`${form} > `, '')}`)),
    ).toEqual([
      'waitFor label Game',
      'click label Game',
      'type Faraway',
      'waitFor button Look up',
      'click button Look up',
      'waitFor button Change box art for Faraway',
      'click button Change box art for Faraway',
      'waitFor dialog Box art > radiogroup Box art for Faraway',
      'waitFor dialog Box art > radiogroup Box art for Faraway > radio Faraway, second printing (2024)',
      'click dialog Box art > radiogroup Box art for Faraway > radio Faraway, second printing (2024)',
      'waitFor dialog Box art > slider Frame the box art for Faraway > presentation ',
      'waitFor dialog Box art > button Zoom in',
      'click dialog Box art > button Zoom in',
      'waitFor dialog Box art > button Zoom in',
      'click dialog Box art > button Zoom in',
      'drag',
      'waitFor dialog Box art > button Done',
      'click dialog Box art > button Done',
      'waitFor button Add to wishlist',
      'click button Add to wishlist',
      'waitFor status ',
    ]);
    const [, from, to] = log.find(([what]) => what === 'drag')!;
    expect(to).toEqual({ x: (from as Point).x - 18, y: (from as Point).y + 24 });
  });
});
