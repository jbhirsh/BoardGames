// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import type { Gif, Point, Target } from './gif-types.ts';
import scenario from './gif-scenarios/return-arrow.ts';

// The return-arrow scenario on a fake page: each tap in order, and main's side stopping at the rulebook.

async function play(side: 'before' | 'after') {
  const log: string[] = [];
  const locator = (name: string) => ({ name, first: () => ({ name }) });
  const page = {
    getByRole: (role: string, options: { name: string | RegExp }) => locator(`${role} ${options.name}`),
  } as unknown as Page;
  const gif = {
    side,
    hold: () => Promise.resolve(),
    click: (_page: Page, target: Target): Promise<Point> => {
      log.push((target as unknown as { name: string }).name);
      return Promise.resolve({ x: 0, y: 0 });
    },
  } as unknown as Gif;
  await scenario.setup();
  await scenario.play(page, gif);
  return log;
}

describe('the return-arrow scenario', () => {
  it('taps a page ref, then the arrow back', async () => {
    expect(await play('after')).toEqual([String.raw`link /p\.\d/`, 'button Back to where you were in the Rule Helper']);
  });

  it('only taps the ref on main, which has no arrow', async () => {
    expect(await play('before')).toEqual([String.raw`link /p\.\d/`]);
  });
});
