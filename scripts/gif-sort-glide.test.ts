// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import sortGlide from './gif-scenarios/sort-glide.ts';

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
    getByPlaceholder: (text: string) => ({ label: text }),
    keyboard: { type: record('type') },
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

describe('the phone sorting glide scenario', () => {
  it('records its own window on the home page', () => {
    expect(sortGlide.path).toBe('/');
    expect(sortGlide.viewport).toEqual({ width: 402, height: 874 });
  });

  it('is ready once the control it starts from is there', async () => {
    const { page, log } = fakes();

    await sortGlide.ready(page);

    expect(log).toEqual([['waitFor']]);
  });

  it('sorts, then changes the view', async () => {
    const { page, gif, log } = fakes();

    await sortGlide.play(page, gif);

    const taps = log.filter(([kind]) => kind === 'click').map(([, label]) => label);
    expect(taps).toEqual([
      `button ${String(/^Filters/)}`,
      `button ${String(/^Sort/)}`,
      'radio Quickest First',
      `button ${String(/^Show \d+ games?$/)}`,
      'Search games...',
      'button Show as cards',
    ]);
    expect(log).toContainEqual(['type', 'ca', { delay: 500 }]);
  });
});
