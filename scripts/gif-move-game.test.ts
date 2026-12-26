// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import bought from './gif-scenarios/move-game.ts';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Where each target is, by how found; unnamed ones are well in-window. */
type Layout = Record<string, { box?: Box; fixed?: boolean }>;
const WINDOW = { width: 402, height: 874 };
const IN_VIEW: Box = { x: 20, y: 400, width: 100, height: 40 };

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string, layout: Layout): Record<string, unknown> {
  const fake: Record<string, unknown> = {
    name,
    boundingBox: () => Promise.resolve(layout[name]?.box ?? IN_VIEW),
    evaluate: () => Promise.resolve(layout[name]?.fixed ?? false),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: (options?: unknown) => {
      log.push(['waitFor', name, options]);
      return Promise.resolve();
    },
    fill: (value: string) => {
      log.push(['fill', name, value]);
      return Promise.resolve();
    },
    getByLabel: (label: string) => locator(log, `${name} > label ${label}`, layout),
    getByText: (text: string) => locator(log, `${name} > text ${text}`, layout),
    getByRole: (role: string, options: { name: string }) => locator(log, `${name} > ${role} ${options.name}`, layout),
  };
  return fake;
}

function fakes(layout: Layout = {}, room = { up: 10_000, down: 10_000 }) {
  const log: unknown[][] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    viewportSize: () => WINDOW,
    // How far the page can still scroll each way.
    evaluate: () => Promise.resolve(room),
    getByRole: (role: string, options: { name: string }) => locator(log, `${role} ${options.name}`, layout),
    getByText: (text: string) => locator(log, `text ${text}`, layout),
    locator: (css: string) => locator(log, `css ${css}`, layout),
    waitForFunction: vi.fn((_fn: string, arg: unknown, options: unknown) => {
      log.push(['settled', arg, options]);
      return Promise.resolve();
    }),
    waitForTimeout: (ms: number) => {
      log.push(['wait', ms]);
      return Promise.resolve();
    },
  };
  const gif = {
    glide: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['glide', 'name' in target ? (target as unknown as { name: string }).name : target]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    click: vi.fn((...args: Parameters<Gif['click']>): Promise<Point> => {
      log.push(['click', (args[1] as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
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

  it('moves the game to Coming soon with its date, looks at Coming Soon, then moves it to the collection, scrolling nowhere when all is in view', async () => {
    const { page, gif, log } = fakes();
    await bought.play(page, gif);
    const sheet = 'dialog Edit Lost Cities';
    expect(log.filter(([what]) => what !== 'wait' && what !== 'settled')).toEqual([
      ['waitFor', 'button Edit Lost Cities', undefined],
      ['glide', 'button Edit Lost Cities'],
      ['click', 'button Edit Lost Cities'],
      ['waitFor', sheet, undefined],
      ['click', `${sheet} > radio Coming soon`],
      ['fill', `${sheet} > label Arrives`, '2026-12-24'],
      ['click', `${sheet} > button Save`],
      ['waitFor', sheet, { state: 'hidden' }],
      ['waitFor', 'button Collection', undefined],
      ['glide', 'button Collection'],
      ['click', 'button Collection'],
      ['waitFor', 'region Coming Soon > button Lost Cities: arriving Dec 24', undefined],
      ['waitFor', 'button Edit Lost Cities', undefined],
      ['glide', 'button Edit Lost Cities'],
      ['click', 'button Edit Lost Cities'],
      ['waitFor', sheet, undefined],
      ['click', `${sheet} > radio Collection`],
      ['click', `${sheet} > button Save`],
      ['waitFor', 'region Coming Soon', { state: 'hidden' }],
    ]);
    expect(log.filter(([what]) => what === 'wait').length).toBeGreaterThan(0);
    expect(vi.mocked(gif.click).mock.calls.every(([on]) => on === page)).toBe(true);
    // The page's three taps are re-aimed and instant; dialog taps go normal pace.
    const aimed = vi.mocked(gif.click).mock.calls.filter(([, , options]) => options !== undefined);
    expect(aimed.map(([, , options]) => options)).toEqual([{ ms: 0 }, { ms: 0 }, { ms: 0 }]);
  });

  describe('keeps every pointer target in the window', () => {
    const BUY = 'button Edit Lost Cities';
    const own = 'button Collection';
    const edit = BUY;
    /** The scrolls and clicks, in order, with the glides that aim a scroll. */
    const moves = (log: unknown[][]) => log.filter(([what]) => ['scroll', 'click', 'glide'].includes(String(what)));

    it('scrolls to a button below the fold, over the middle of the screen, before clicking it', async () => {
      // Its middle is 990 + 20 = 1010px down a 874px window: 573px to bring it to 437.
      const { page, gif, log } = fakes({ [BUY]: { box: { x: 20, y: 990, width: 60, height: 40 } } });
      await bought.play(page, gif);
      expect(moves(log).slice(0, 4)).toEqual([
        ['glide', { x: 201, y: 437 }],
        ['scroll', 573],
        ['glide', BUY],
        ['click', BUY],
      ]);
      // The same pencil is tapped again under Coming Soon, and is as far down there.
      expect(vi.mocked(gif.scroll)).toHaveBeenCalledTimes(2);
    });

    it('waits, frame by frame, for the page to stop moving after a scroll and again after the glide, before it taps', async () => {
      const { page, gif, log } = fakes({ [BUY]: { box: { x: 20, y: 990, width: 60, height: 40 } } });
      await bought.play(page, gif);
      const order = log.map(([what, on]) =>
        what === 'click' ? on : what === 'glide' && typeof on === 'string' ? `glide ${on}` : what,
      );
      const at = order.indexOf('scroll');
      expect(order.slice(at, at + 5)).toEqual(['scroll', 'settled', `glide ${BUY}`, 'settled', BUY]);
      expect(log.find(([what]) => what === 'settled')?.[2]).toEqual({ polling: 'raf' });
    });

    it('waits once for each tap that needs no scroll, between its glide and the tap', async () => {
      const { page, gif, log } = fakes();
      await bought.play(page, gif);
      const order = log.map(([what, on]) =>
        what === 'click' ? on : what === 'glide' && typeof on === 'string' ? `glide ${on}` : what,
      );
      expect(order.filter((what) => what === 'settled')).toHaveLength(3);
      expect(order.slice(order.indexOf(`glide ${BUY}`), order.indexOf(`glide ${BUY}`) + 3)).toEqual([
        `glide ${BUY}`,
        'settled',
        BUY,
      ]);
      expect(gif.scroll).not.toHaveBeenCalled();
    });

    it('scrolls back up to a toggle the page left above the window, and down to a card below it', async () => {
      const { page, gif, log } = fakes({
        [own]: { box: { x: 20, y: -200, width: 80, height: 40 } },
        [edit]: { box: { x: 20, y: 800, width: 90, height: 30 } },
      });
      await bought.play(page, gif);
      expect(vi.mocked(gif.scroll).mock.calls.map(([, dy]) => dy)).toEqual([378, -617, 378]);
      const order = moves(log).map(([what, on]) =>
        what === 'click' ? on : what === 'glide' && typeof on === 'string' ? `glide ${on}` : what,
      );
      const sheet = 'dialog Edit Lost Cities';
      expect(order.slice(-10)).toEqual([
        'glide',
        'scroll',
        `glide ${own}`,
        own,
        'glide',
        'scroll',
        `glide ${edit}`,
        edit,
        `${sheet} > radio Collection`,
        `${sheet} > button Save`,
      ]);
    });

    it('does not scroll for the phone’s bar along the bottom, which stays put and is in the window', async () => {
      const { page, gif } = fakes({ [own]: { box: { x: 20, y: 810, width: 90, height: 44 }, fixed: true } });
      await bought.play(page, gif);
      expect(gif.scroll).not.toHaveBeenCalled();
    });

    it('scrolls for a fixed target that is not in the window, and leaves a target with no box to its click', async () => {
      const off = fakes({ [own]: { box: { x: 20, y: 900, width: 90, height: 44 }, fixed: true } });
      await bought.play(off.page, off.gif);
      expect(off.gif.scroll).toHaveBeenCalledTimes(1);
      const hidden = fakes({ [own]: { box: undefined } });
      hidden.page.viewportSize = () => WINDOW;
      await bought.play(hidden.page, hidden.gif);
      expect(hidden.gif.scroll).not.toHaveBeenCalled();
    });

    it('sends no wheel, so draws no arrow, when the page cannot scroll that way', async () => {
      const { page, gif } = fakes({ [BUY]: { box: { x: 20, y: 800, width: 60, height: 40 } } }, { up: 0, down: 0 });
      await bought.play(page, gif);
      expect(gif.scroll).not.toHaveBeenCalled();
    });

    it('still wheels for a target outside the window, as a sheet may scroll it', async () => {
      const { page, gif } = fakes({ [BUY]: { box: { x: 20, y: 990, width: 60, height: 40 } } }, { up: 0, down: 0 });
      await bought.play(page, gif);
      expect(vi.mocked(gif.scroll).mock.calls[0]?.[1]).toBe(573);
    });
  });
});
