// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import { QUEST } from '../e2e/cards.ts';
import chips from './gif-scenarios/helper-chips.ts';

/** A locator that logs what is done to it, named by how it was found. */
function locator(log: unknown[][], name: string): Record<string, unknown> {
  return {
    name,
    or: () => locator(log, name),
    isVisible: () => Promise.resolve(false),
    waitFor: () => {
      log.push(['waitFor', name]);
      return Promise.resolve();
    },
    click: () => {
      log.push(['click', name]);
      return Promise.resolve();
    },
    getByRole: (role: string, options?: { name: string }) =>
      locator(log, `${name} > ${role}${options ? ` ${options.name}` : ''}`),
  };
}

function fakes() {
  const log: unknown[][] = [];
  const page = {
    route: vi.fn(() => Promise.resolve()),
    getByRole: (role: string, options?: { name: string }) => locator(log, options ? `${role} ${options.name}` : role),
  };
  const gif = {
    hold: () => Promise.resolve(),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { name: string }).name]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, route: page.route, gif, log };
}

describe('the helper-chips scenario', () => {
  it('records a desktop, dark, on the fixture game’s rules page', () => {
    expect(chips.path).toBe(`/rules/${QUEST}`);
    expect(chips.viewport).toEqual({ width: 1470, height: 956 });
    expect(chips.colorScheme).toBe('dark');
  });

  it('answers the games queries', async () => {
    const { page, route } = fakes();
    await chips.setup(page);
    expect(route).toHaveBeenCalledOnce();
  });

  it('is ready on How to play, with the chips folded', async () => {
    const { page, log } = fakes();
    await chips.ready(page);
    expect(log).toContainEqual(['click', 'group Rule Helper > button How to play']);
    expect(log.at(-1)).toEqual(['waitFor', 'button +2']);
  });

  it('opens the fold and closes it', async () => {
    const { page, gif, log } = fakes();
    await chips.play(page, gif);
    expect(log).toEqual([
      ['click', 'button +2'],
      ['click', 'button Fewer'],
    ]);
  });
});
