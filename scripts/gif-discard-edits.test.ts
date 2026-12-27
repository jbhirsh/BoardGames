// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import discard from './gif-scenarios/discard-edits.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  const child = (next: string) => locator(log, next);
  return {
    name,
    boundingBox: () => Promise.resolve({ x: 20, y: 400, width: 100, height: 40 }),
    waitFor: (options?: unknown) => {
      log.push(['waitFor', name, options]);
      return Promise.resolve();
    },
    fill: (value: string) => {
      log.push(['fill', name, value]);
      return Promise.resolve();
    },
    locator: (selector: string) => child(`${name} > ${selector}`),
    first: () => child(name),
    getByRole: (role: string, options?: { name: string | RegExp }) =>
      child(`${name} > ${role}${options ? ` ${String(options.name)}` : ''}`),
  };
}

function fakes(side: 'before' | 'after' = 'after') {
  const log: unknown[][] = [];
  let handler!: (route: unknown) => unknown;
  const page = {
    route: vi.fn((_match: unknown, h: (route: unknown) => unknown) => {
      handler = h;
      return Promise.resolve();
    }),
    getByRole: (role: string, options: { name: string }) => locator(log, `${role} ${options.name}`),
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
    side,
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log, handle: () => handler };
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

const clicks = (log: unknown[][]) => log.filter(([what]) => what === 'click').map(([, name]) => name);

describe('the discard-edits scenario', () => {
  it('records the phone, dark, on the shelf game', () => {
    expect(discard.path).toBe('/?v=grid&q=lost%20cities');
    expect(discard.viewport).toEqual({ width: 402, height: 874 });
    expect(discard.colorScheme).toBe('dark');
  });

  it('answers as the owner', async () => {
    const { page, handle } = fakes();
    await discard.setup(page);
    expect(await answerOf(handle, 'Session')).toEqual({ session: { admin: true } });
    expect(await answerOf(handle, 'Games')).toHaveProperty('games');
  });

  it('is ready once the game has its pencil', async () => {
    const { page, log } = fakes();
    await discard.ready(page);
    expect(log).toEqual([['waitFor', 'button Edit Lost Cities', undefined]]);
  });

  it('types a name, answers Cancel, then discards', async () => {
    const { page, gif, log } = fakes();
    await discard.play(page, gif as Gif);
    const sheet = 'dialog Edit Lost Cities';
    expect(log).toContainEqual(['fill', `${sheet} > textbox Name`, 'Lost Cities: Rivals']);
    expect(clicks(log)).toEqual([
      'button Edit Lost Cities',
      `${sheet} > button Close Edit game`,
      'alertdialog Discard your edits? > button Cancel',
      `${sheet} > button Close Edit game`,
      'alertdialog Discard your edits? > button Discard edits',
    ]);
  });

  it('stops at the closed sheet on main, which has no prompt', async () => {
    const { page, gif, log } = fakes('before');
    await discard.play(page, gif as Gif);
    expect(clicks(log)).toEqual(['button Edit Lost Cities', 'dialog Edit Lost Cities > button Close Edit game']);
  });
});
