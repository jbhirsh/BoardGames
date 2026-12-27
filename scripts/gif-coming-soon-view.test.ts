// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import comingSoonView from './gif-scenarios/coming-soon-view.ts';

// The Coming Soon view scenario (#428) on a fake page: waits and taps, in
// order.

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    scrollIntoViewIfNeeded: () => {
      log.push(['scrollIntoView', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options: { name: string | RegExp }) => locator(log, `${name} > ${role} ${options.name}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  const page = {
    getByRole: (role: string, options: { name: string | RegExp }) => locator(log, `${role} ${options.name}`),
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
      log.push(['glide', (target as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    click: vi.fn((...args: Parameters<Gif['click']>): Promise<Point> => {
      log.push(['click', (args[1] as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
    swipe: vi.fn(),
    drag: vi.fn(),
    scroll: vi.fn(),
    side: 'after',
    origin: 'http://127.0.0.1:4192',
  } as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the Coming Soon view scenario', () => {
  it('opens at the page, with Coming Soon in view', async () => {
    const { page, log } = fakes();
    expect(comingSoonView.path).toBe('/');
    await comingSoonView.ready!(page);
    expect(log).toEqual([
      ['waitFor', 'region Coming Soon'],
      ['scrollIntoView', 'region Coming Soon'],
    ]);
  });

  it('switches to cards, pages Arkham’s card to its expansion, and goes back to rows', async () => {
    const { page, gif, log } = fakes();
    await comingSoonView.play(page, gif);
    expect(log.filter(([what]) => what === 'tap').map(([, name]) => name)).toEqual([
      'button Show as cards',
      'region Coming Soon > button Next: Dunwich Horror',
      'button Show as rows',
    ]);
    expect(log).toContainEqual(['waitFor', 'region Coming Soon > button Next: Arkham Horror: Remastered']);
  });
});
