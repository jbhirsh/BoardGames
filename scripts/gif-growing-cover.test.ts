// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import growingCover from './gif-scenarios/growing-cover.ts';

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
  });
  const page = {
    getByRole: named,
  };
  const gif = {
    hold: record('wait'),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the growing cover scenario', () => {
  it('records a phone on the home page', () => {
    expect(growingCover.path).toBe('/');
    expect(growingCover.viewport).toEqual({ width: 402, height: 874 });
  });

  it('is ready once a game it opens is there', async () => {
    const { page, log } = fakes();

    await growingCover.ready(page);

    expect(log).toEqual([['waitFor', { state: 'attached' }]]);
  });

  it('opens and closes a game from its row, then from its card', async () => {
    const { page, gif, log } = fakes();

    await growingCover.play(page, gif);

    const taps = log.filter(([kind]) => kind === 'click').map(([, label]) => label);
    const open = ['heading Azul', 'button Close'];
    expect(taps).toEqual([...open, 'button Show as cards', ...open]);
  });
});
