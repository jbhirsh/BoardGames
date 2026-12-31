// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import phone from './gif-scenarios/hero-turn.ts';
import desktop from './gif-scenarios/hero-turn-desktop.ts';

/** A page and gif that log every call, naming each element by its role and name. */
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
  const gif = {
    hold: record('wait'),
    click: vi.fn((_page: Page, target: Target): Promise<Point> => {
      log.push(['click', (target as unknown as { label: string }).label]);
      return Promise.resolve({ x: 0, y: 0 });
    }),
  } as unknown as Gif;
  return { page: { getByRole: named } as unknown as Page, gif, log };
}

describe.each([
  [phone, 'hero-turn', { width: 402, height: 874 }, 'heading '],
  [desktop, 'hero-turn-desktop', { width: 1470, height: 956 }, 'button More about '],
])('the turning row scenario', (scenario, name, viewport, opener) => {
  it(`records ${name} on the home page`, () => {
    expect(scenario).toMatchObject({ name, path: '/', viewport });
  });

  it('is ready once a game it opens is there, then opens and closes two games', async () => {
    const { page, gif, log } = fakes();

    await scenario.ready(page);
    await scenario.play(page, gif);

    expect(log[0]).toEqual(['waitFor', { state: 'attached' }]);
    expect(log.filter(([kind]) => kind === 'click').map(([, label]) => label)).toEqual([
      `${opener}Azul`,
      'button Close',
      `${opener}7 Wonders`,
      'button Close',
    ]);
  });
});
