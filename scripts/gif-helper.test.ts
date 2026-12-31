// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import column from './gif-scenarios/helper-column.ts';
import dock from './gif-scenarios/helper-dock.ts';

function fakes(side: Gif['side'] = 'after') {
  const log: string[] = [];
  const locator = (name: string): Record<string, unknown> => ({
    name,
    first: () => locator(name),
    waitFor: () => Promise.resolve(void log.push(`wait ${name}`)),
    getByRole: (role: string, options: { name: string }) => locator(`${name} > ${role} ${options.name}`),
  });
  const page = {
    getByRole: (role: string, options: { name: string }) => locator(`${role} ${options.name}`),
  };
  const gif = {
    side,
    hold: () => Promise.resolve(),
    click: (_page: Page, target: Target): Promise<Point> => {
      log.push((target as unknown as { name: string }).name);
      return Promise.resolve({ x: 0, y: 0 });
    },
  } as unknown as Gif;
  return { page: page as unknown as Page, gif, log };
}

describe('the Rule Helper scenarios', () => {
  it('record a phone and a desktop, dark, once the rulebook is in', async () => {
    expect([dock.viewport?.width, column.viewport?.width]).toEqual([402, 1470]);
    for (const scenario of [dock, column]) {
      const { page, log } = fakes();
      await scenario.ready(page);
      expect(log).toEqual(['wait button Search the rulebook']);
    }
  });

  it('open the dock from a tab, show Ask AI, and drop it on a page number', async () => {
    const { page, gif, log } = fakes();
    await dock.play(page, gif);
    expect(log).toEqual([
      'group Rule Helper > button Setup',
      'group Rule Helper > button Ask AI',
      'group Rule Helper > button Setup',
      'link Base game, p.4',
    ]);
  });

  it('open the column from its button, show Ask AI, and close it', async () => {
    const { page, gif, log } = fakes();
    await column.play(page, gif);
    expect(log).toEqual(['button Rule Helper', 'group Rule Helper > button Ask AI', 'button Close Rule Helper']);
  });

  it('only hold the page on main, which has neither', async () => {
    for (const scenario of [dock, column]) {
      const { page, gif, log } = fakes('before');
      await scenario.play(page, gif);
      expect(log).toEqual([]);
    }
  });
});
