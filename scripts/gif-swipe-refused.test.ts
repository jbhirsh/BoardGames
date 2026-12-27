// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { HoldingGif, Point, Target } from './gif-types.ts';
import swipe from './gif-scenarios/swipe-refused.ts';

interface Touched {
  type: string;
  y: number;
}

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], touches: Touched[], name: string): Record<string, unknown> {
  const child = (next: string) => locator(log, touches, next);
  const element = {
    dispatchEvent: (event: Event & { touches: { clientY: number }[] }) => {
      touches.push({ type: event.type, y: event.touches[0]!.clientY });
      return true;
    },
  };
  return {
    name,
    boundingBox: () => Promise.resolve({ x: 20, y: 400, width: 100, height: 40 }),
    elementHandle: () => Promise.resolve({ handle: name }),
    waitFor: (options?: unknown) => {
      log.push(['waitFor', name, options]);
      return Promise.resolve();
    },
    fill: (value: string) => {
      log.push(['fill', name, value]);
      return Promise.resolve();
    },
    evaluate: (run: (el: unknown, arg: unknown) => void, arg: unknown) => Promise.resolve(run(element, arg)),
    locator: (selector: string) => child(`${name} > ${selector}`),
    first: () => child(name),
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      child(`${name} > ${role}${options ? ` ${String(options.name)}` : ''}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  const touches: Touched[] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    getByRole: (role: string, options: { name: string }) => locator(log, touches, `${role} ${options.name}`),
    viewportSize: () => ({ width: 402, height: 874 }),
    waitForFunction: () => Promise.resolve(),
    waitForTimeout: () => Promise.resolve(),
  };
  const gif = {
    glide: vi.fn((): Promise<Point> => Promise.resolve({ x: 0, y: 0 })),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    clickInShot: vi.fn((_page: Page, target: Target): Promise<void> => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve();
    }),
    hold: vi.fn(() => Promise.resolve()),
  } as unknown as HoldingGif;
  return { page: page as unknown as Page, gif, log, touches, handle: () => handler };
}

async function answerOf(handle: () => (route: unknown) => unknown, name: string) {
  const fulfill = vi.fn();
  const request = {
    method: () => 'POST',
    url: () => 'http://x/api/graphql',
    postDataJSON: () => ({ operationName: name, variables: {} }),
  };
  await handle()({ request: () => request, fulfill, fallback: vi.fn() });
  const sent = fulfill.mock.calls[0]?.[0] as { body: string } | undefined;
  return sent ? (JSON.parse(sent.body) as { data: Record<string, unknown> }).data : null;
}

describe('the swipe-refused scenario', () => {
  it('records the phone, dark, on the shelf game', () => {
    expect(swipe.path).toBe('/?v=grid&q=lost%20cities');
    expect(swipe.viewport).toEqual({ width: 402, height: 874 });
    expect(swipe.colorScheme).toBe('dark');
  });

  it('answers as the owner, with every part drafted', async () => {
    const { page, handle } = fakes();
    await swipe.setup(page);
    expect(await answerOf(handle, 'Session')).toEqual({ session: { admin: true } });
    const stored = (await answerOf(handle, 'GameCards')) as { gameCards: Array<{ status: string }> };
    expect(stored.gameCards.map((c) => c.status)).toEqual(['draft', 'draft', 'draft', 'draft']);
  });

  it('is ready once the game has its pencil', async () => {
    const { page, log } = fakes();
    await swipe.ready(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities', undefined]]);
  });

  it('edits a rule, drags the review down by its grab bar, and answers Cancel', async () => {
    const { page, gif, log, touches } = fakes();
    await swipe.play(page, gif);
    const cards = 'dialog Review cards for Lost Cities';
    expect(log.filter(([what]) => what === 'click').map(([, name]) => name)).toEqual([
      'button Edit Lost Cities',
      'dialog Edit Lost Cities > button Review',
      `${cards} > button ${String(/^Scoring Rules/)}`,
      `${cards} > button Edit rules`,
      'dialog Discard your edits? > button Cancel',
    ]);
    expect(log).toContainEqual(['fill', `${cards} > textbox Rule 1`, 'Hold a continent: **4** points a turn']);
    expect(touches.map((t) => t.type)).toEqual(['touchstart', ...Array(8).fill('touchmove'), 'touchend']);
    expect(touches.at(-1)!.y - touches[0]!.y).toBe(240);
  });
});
