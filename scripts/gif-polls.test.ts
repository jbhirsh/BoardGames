// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import polls from './gif-scenarios/polls.ts';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** Where each target is on the page, by how it was found; a target not named is well inside the window. */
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
    getByLabel: (label: string | RegExp) => locator(log, `${name} > label ${String(label)}`, layout),
    getByText: (text: string) => locator(log, `${name} > text ${text}`, layout),
    getByRole: (role: string, options: { name: string | RegExp }) =>
      locator(log, `${name} > ${role} ${String(options.name)}`, layout),
    first: () => locator(log, `${name} first`, layout),
    nth: (n: number) => locator(log, `${name} nth ${n}`, layout),
  };
  return fake;
}

function fakes(layout: Layout = {}) {
  const log: unknown[][] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    viewportSize: () => WINDOW,
    keyboard: { type: (text: string) => Promise.resolve(void log.push(['type', text])) },
    getByRole: (role: string, options: { name: string | RegExp }) =>
      locator(log, `${role} ${String(options.name)}`, layout),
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

describe('the polls scenario', () => {
  it('opens on the home page in grid view', () => {
    expect(polls.path).toBe('/?d=60&v=grid');
  });

  it('answers as the owner, and the poll holds what a friend ticks', async () => {
    const { page, handle } = fakes();
    await polls.setup(page);
    expect((await answerOf(handle, 'CreatePoll')).data).toEqual({ createPoll: { id: '0123456789abcdef' } });
    const before = (await answerOf(handle, 'Poll')).data as { poll: { mine: unknown; games: string[] } };
    expect(before.poll.mine).toBeNull();
    expect(before.poll.games).toHaveLength(3);
    await answerOf(handle, 'SetBallot', { name: 'Jordan', picks: ['a'] });
    const after = (await answerOf(handle, 'Poll')).data as { poll: { mine: unknown } };
    expect(after.poll.mine).toEqual({ name: 'Jordan', picks: ['a'] });
  });

  it('is ready once the Poll pill shows', async () => {
    const { page, log } = fakes();
    await polls.ready(page);
    expect(log).toEqual([['waitFor', 'button Poll', undefined]]);
  });

  it('starts the poll, ticks a game as Jordan, then ticks another', async () => {
    const { page, gif, log } = fakes();
    await polls.play(page, gif);
    expect(log.filter(([what]) => what === 'click' || what === 'type')).toEqual([
      ['click', 'button Poll'],
      ['click', 'dialog Start a poll > button Create poll'],
      ['click', 'button /^Vote for / first'],
      ['click', "dialog Who's voting? > label /first name/"],
      ['type', 'Jordan'],
      ['click', "dialog Who's voting? > button Vote"],
      ['click', 'button /^Vote for / nth 2'],
    ]);
  });
});
