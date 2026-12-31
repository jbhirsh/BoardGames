// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import menuClose from './gif-scenarios/filters-menu-close.ts';

/** A page and gif that log every call, in order, naming each element by its role and name. */
function fakes() {
  const log: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      log.push([name, ...args]);
      return Promise.resolve();
    };
  const named = (role: string, options?: { name?: string | RegExp }) => ({
    label: `${role} ${String(options?.name)}`,
    getByRole: named,
    waitFor: record('waitFor'),
    blur: record('blur'),
  });
  const page = { getByRole: named, addInitScript: record('addInitScript') };
  const gif = {
    hold: record('wait'),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the filters menu close scenario', () => {
  it('records the phone at its own size on the home page', () => {
    expect(menuClose.path).toBe('/');
    expect(menuClose.viewport).toEqual({ width: 402, height: 874 });
  });

  it('stops the mouse events iOS leaves out, before the page loads', async () => {
    const { page, log } = fakes();

    await menuClose.setup(page);

    expect(log).toEqual([['addInitScript', { content: expect.stringContaining("'mousedown'") as string }]]);
  });

  it('is ready once the Filters button is there', async () => {
    const { page, log } = fakes();

    await menuClose.ready(page);

    expect(log).toEqual([['waitFor']]);
  });

  it('opens Sort, drops its focus as iOS does, and taps the sheet title', async () => {
    const { page, gif, log } = fakes();

    await menuClose.play(page, gif);

    expect(log.filter(([kind]) => kind === 'click' || kind === 'blur').map(([kind, label]) => label ?? kind)).toEqual([
      `button ${String(/^Filters/)}`,
      `button ${String(/^Sort/)}`,
      'blur',
      'heading Filters',
    ]);
  });
});
